"""FoodPulse: transaction-aware PostgreSQL tracking for complete Bronze manifests."""
import json
import os
import tempfile
from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4

import pandas as pd
from sqlalchemy import text

try:
    from .postgres_client import get_postgres_engine
except ModuleNotFoundError as exc:
    if exc.name != __package__+'.postgres_client':
        raise
    from sqlalchemy import create_engine
    def get_postgres_engine():
        return create_engine(os.environ['DATABASE_URL'],pool_pre_ping=True)
from .export_postgres import TABLES
from .s3_client import BUCKET_NAME, get_s3_client, upload_file

NAMES = ('categories','menu_items','ingredients','recipe_items','inventory',
         'stock_movements','sales_channels','orders','order_items')
if set(TABLES)!=set(NAMES) or len(TABLES)!=len(NAMES):
    raise RuntimeError('Unexpected source table list. Review tracking before enabling.')

DDL = [
    """CREATE SCHEMA IF NOT EXISTS fp_sync""",
    """CREATE TABLE IF NOT EXISTS fp_sync.events (
        xid bigint NOT NULL, source_name text NOT NULL, claimed_by text,
        PRIMARY KEY(xid,source_name))""",
    """CREATE TABLE IF NOT EXISTS fp_sync.state (
        id integer PRIMARY KEY CHECK(id=1), active_run text,
        last_ok jsonb, finished_at timestamptz)""",
    """INSERT INTO fp_sync.state(id) VALUES(1) ON CONFLICT DO NOTHING""",
    """CREATE OR REPLACE FUNCTION fp_sync.touch_table() RETURNS trigger
       LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
       BEGIN
           IF TG_TABLE_SCHEMA <> 'public' THEN RAISE EXCEPTION 'unexpected source'; END IF;
           IF TG_OP <> 'TRUNCATE' THEN
              IF NOT EXISTS (SELECT FROM changed_rows LIMIT 1) THEN RETURN NULL; END IF;
           END IF;
           INSERT INTO fp_sync.events(xid,source_name)
           VALUES (pg_current_xact_id()::text::bigint,TG_TABLE_NAME)
           ON CONFLICT DO NOTHING;
           RETURN NULL;
       END $$""",
    'REVOKE ALL ON FUNCTION fp_sync.touch_table() FROM PUBLIC',
]
OPS={'insert':'NEW','update':'NEW','delete':'OLD','truncate':None}


def setup(conn):
    if conn.dialect.name!='postgresql' or conn.scalar(text('select current_database()'))!='foodpulse':
        raise RuntimeError('Expected the FoodPulse operational database named foodpulse.')
    conn.execute(text("SET LOCAL lock_timeout='5s'"))
    for stmt in DDL:
        conn.execute(text(stmt))
    for name in sorted(NAMES):
        for op,kind in OPS.items():
            ref=f'REFERENCING {kind} TABLE AS changed_rows' if kind else ''
            conn.execute(text(f"""CREATE OR REPLACE TRIGGER fp_watch_{op}
                 AFTER {op} ON public.{name} {ref}
                 FOR EACH STATEMENT EXECUTE FUNCTION fp_sync.touch_table()"""))
    # Installing or reinstalling requires one complete baseline.
    conn.execute(text('UPDATE fp_sync.state SET last_ok=NULL, active_run=NULL WHERE id=1'))
    check(conn)


def check(conn):
    found=set(conn.execute(text("""
      SELECT c.relname,t.tgname FROM pg_trigger t
      JOIN pg_class c ON c.oid=t.tgrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND t.tgenabled IN ('O','A')
      AND t.tgfoid='fp_sync.touch_table()'::regprocedure
    """)).tuples())
    expected={(n,'fp_watch_'+op) for n in NAMES for op in OPS}
    if not expected.issubset(found):
        raise RuntimeError('Missing or disabled FoodPulse triggers. Repair and rebaseline.')


def status(conn):
    check(conn)
    print('Last successful checkpoint:',conn.scalar(text(
        "SELECT last_ok->>'run_id' FROM fp_sync.state WHERE id=1")) or 'baseline required')
    print('Pending tables:',list(conn.scalars(text(
        'SELECT DISTINCT source_name FROM fp_sync.events ORDER BY source_name'))))


def extract(engine, force=False):
    prefix=os.getenv('S3_BRONZE_PREFIX','bronze').rstrip('/')
    if not prefix or not BUCKET_NAME:
        raise RuntimeError('Missing bucket or prefix.')
    run=uuid4().hex
    now=datetime.now(timezone.utc)
    base=f'{prefix}/postgres/date={now.date()}/run_id={run}'
    context={'bucket':BUCKET_NAME,'prefix':prefix,'version':1}
    with tempfile.TemporaryDirectory() as temp:
        local=Path(temp)
        with engine.connect().execution_options(isolation_level='REPEATABLE READ') as conn:
            with conn.begin():
                check(conn)
                last_ok, prior_run=conn.execute(text('SELECT last_ok,active_run FROM fp_sync.state WHERE id=1 FOR UPDATE')).one()
                state=last_ok or {}
                old=state.get('tables',{})
                changed=set(conn.scalars(text('SELECT DISTINCT source_name FROM fp_sync.events')))
                if force or (prior_run and not changed) or state.get('context')!=context or set(old)!=set(NAMES):
                    changed=set(NAMES)
                if not changed:
                    print('No committed source changes. Skipping Bronze, Silver and warehouse work.')
                    return None
                # Claim only visible transactions. Writes during this run remain pending.
                conn.execute(text('UPDATE fp_sync.state SET active_run=:run WHERE id=1'),{'run':run})
                conn.execute(text('UPDATE fp_sync.events SET claimed_by=:run'),{'run':run})
                if changed!=set(NAMES):
                    client=get_s3_client()
                    for name in sorted(set(NAMES)-changed):
                        item=old[name]
                        try:
                            meta=client.head_object(Bucket=BUCKET_NAME,Key=item['object_key'])
                        except Exception as exc:
                            code=str(getattr(exc,'response',{}).get('Error',{}).get('Code',''))
                            if code not in ('404','NoSuchKey','NotFound'):
                                raise
                            changed.add(name)
                        else:
                            if (not item.get('etag') or meta.get('ETag')!=item['etag']
                                or meta.get('ContentLength')!=item.get('bytes')):
                                changed.add(name)
                tables={}
                for name in TABLES:
                    if name not in changed:
                        tables[name]=dict(old[name])
                        continue
                    path=local/(name+'.csv')
                    count=0
                    for number,chunk in enumerate(pd.read_sql_query(
                            text(f'SELECT * FROM public.{name}'),conn,chunksize=10000,coerce_float=False)):
                        chunk.to_csv(path,mode='a' if number else 'w',header=not number,index=False,encoding='utf-8')
                        count+=len(chunk)
                    if not path.exists() or not path.stat().st_size:
                        raise RuntimeError('Missing CSV header for '+name)
                    tables[name]={'rows':count,'object_key':f'{base}/{name}.csv','bytes':path.stat().st_size}
        client=get_s3_client()
        for name in sorted(changed):
            info=tables[name]
            info['s3_uri']=upload_file(local/(name+'.csv'),info['object_key'])
            head=client.head_object(Bucket=BUCKET_NAME,Key=info['object_key'])
            if head.get('ContentLength')!=info['bytes'] or not head.get('ETag'):
                raise RuntimeError('S3 object verification failed for '+name)
            info['etag']=head['ETag']
        manifest=dict(run_id=run,source='postgresql',extracted_at=now.isoformat(),
            extraction_type='full_snapshot',tables=tables,total_tables=len(tables),
            total_rows=sum(t['rows'] for t in tables.values()),manifest_key=base+'/manifest.json',
            context=context,refreshed_tables=sorted(changed),reused_tables=sorted(set(NAMES)-changed))
        path=local/'manifest.json'
        path.write_text(json.dumps(manifest,indent=2),encoding='utf-8')
        upload_file(path,manifest['manifest_key'])
        print('Bronze CSVs uploaded:',manifest['refreshed_tables'],'Reused:',manifest['reused_tables'])
        return manifest


def commit_success(engine,manifest):
    run=manifest['run_id']
    if set(manifest['tables'])!=set(NAMES):
        raise RuntimeError('Incomplete extraction manifest')
    with engine.begin() as conn:
        row=conn.execute(text("SELECT active_run,last_ok->>'run_id' FROM fp_sync.state WHERE id=1 FOR UPDATE")).one()
        if row[0] is None and row[1]==run:
            return
        if row[0]!=run:
            raise RuntimeError('Stale checkpoint. A newer extraction owns the pending changes.')
        conn.execute(text('DELETE FROM fp_sync.events WHERE claimed_by=:run'),dict(run=run))
        conn.execute(text("""UPDATE fp_sync.state SET active_run=NULL,finished_at=now(),
                            last_ok=CAST(:doc AS jsonb) WHERE id=1"""),dict(doc=json.dumps(manifest)))
    print('FoodPulse checkpoint saved:',run)


def run_extract():
    from airflow.sdk import get_current_context
    try:
        from airflow.sdk.exceptions import AirflowSkipException
    except ImportError:
        from airflow.exceptions import AirflowSkipException
    dag_run=get_current_context().get('dag_run')
    conf=getattr(dag_run,'conf',None) or {}
    engine=get_postgres_engine()
    try:
        manifest=extract(engine,force=conf.get('force_full') is True)
        if manifest is None:
            raise AirflowSkipException('No changes since the last successful refresh')
        return manifest
    finally:
        engine.dispose()


def finish(manifest):
    engine=get_postgres_engine()
    try:
        commit_success(engine,manifest)
    finally:
        engine.dispose()



def verified_manifest_path(manifest,client):
    """Require the exact immutable prior metadata for every shared object."""
    ctx={'bucket':BUCKET_NAME,'prefix':os.getenv('S3_BRONZE_PREFIX','bronze').rstrip('/'),'version':1}
    if manifest.get('context')!=ctx or set(manifest['tables'])!=set(NAMES):
        raise ValueError('Unexpected bucket, schema or table set')
    run=manifest['run_id']
    day=datetime.fromisoformat(manifest['extracted_at']).astimezone(timezone.utc).date()
    base=f"{ctx['prefix']}/postgres/date={day}/run_id={run}"
    current=set(manifest['refreshed_tables'])
    reused=set(manifest['reused_tables'])
    if not current or current & reused or current|reused!=set(NAMES):
        raise ValueError('Invalid table provenance')
    engine=get_postgres_engine()
    try:
        with engine.connect() as c:
            active,prev=c.execute(text('SELECT active_run,last_ok FROM fp_sync.state WHERE id=1')).one()
    finally:
        engine.dispose()
    if active!=run:
        raise ValueError('Unexpected extraction run')
    for n,t in manifest['tables'].items():
        if n in reused:
            if not prev or prev.get('context')!=ctx or prev['tables'][n]!=t:
                raise ValueError('Unverified historical reference for '+n)
        elif t['object_key']!=f'{base}/{n}.csv':
            raise ValueError('Incorrect current-run path for '+n)
        head=client.head_object(Bucket=BUCKET_NAME,Key=t['object_key'])
        if head.get('ETag')!=t['etag'] or head.get('ContentLength')!=t['bytes']:
            raise ValueError('Changed S3 object for '+n)
    return base+'/manifest.json'


def reserve(engine,force=False):
    # Compatibility mode: keep all existing extraction and verification code.
    run=uuid4().hex
    with engine.begin() as c:
        check(c)
        last,active=c.execute(text('SELECT last_ok,active_run FROM fp_sync.state WHERE id=1 FOR UPDATE')).one()
        if last and not active and not force and not c.scalar(text('SELECT EXISTS(SELECT FROM fp_sync.events)')):
            return None
        c.execute(text('UPDATE fp_sync.state SET active_run=:run WHERE id=1'),dict(run=run))
        c.execute(text('UPDATE fp_sync.events SET claimed_by=:run'),dict(run=run))
    return dict(run_id=run, mode='gate', tables={n:{} for n in NAMES})


def gate():
    from airflow.sdk import get_current_context
    try:
        from airflow.sdk.exceptions import AirflowSkipException
    except ImportError:
        from airflow.exceptions import AirflowSkipException
    conf=getattr(get_current_context().get('dag_run'),'conf',None) or {}
    engine=get_postgres_engine()
    try:
        ticket=reserve(engine,conf.get('force_full') is True)
        if ticket is None:
            raise AirflowSkipException('No source changes. Custom pipeline skipped.')
        return ticket
    finally:
        engine.dispose()


if __name__=='__main__':
    import sys
    engine=get_postgres_engine()
    try:
        command=sys.argv[1] if len(sys.argv)==2 else 'status'
        if command not in ('status','setup'):
            raise SystemExit('Use setup or status.')
        with engine.begin() as conn:
            if command=='setup':
                setup(conn)
            status(conn)
    finally:
        engine.dispose()
