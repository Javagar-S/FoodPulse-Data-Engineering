import {fields} from '../../utils/importMapping.js'

const aliases = {
  external_order_id:['order number','order ref','order ref no','invoice number','invoice no','bill no','bill number','transaction id','booking id','swiggy order id','zomato order id','order code'],
  order_date:['ordered at','order time stamp','placed at','order placed at','order created at','invoice date','bill date','transaction date','date and time'],
  sku:['item sku','menu sku','sku code','product sku','food code','menu item code','stock keeping unit'],
  quantity:['item qty','ordered qty','qty sold','quantity sold','no of units','number of units','units sold','total quantity'],
  unit_price:['rate','unit rate','unit selling price','price per unit','price per item','rate per unit','sale price','selling price per unit'],
  unit_food_cost:['food cost per unit','food cost per item','cost per unit','cost per item','unit preparation cost','unit cost price','cost price per unit','historical food cost per unit'],
  order_type:['order mode','fulfilment type','fulfillment type','dining mode','service mode','delivery type'],
  discount_amount:['order discount','discount amt','total discount'],
  commission_amount:['platform commission','commission amt','commission fee'],
  packaging_cost:['packing cost','packaging expense','packing charges','packaging charges'],
  tax_amount:['gst amount','tax amt','total tax']
}
const norm = x => x.toLowerCase().replace(/\b(inr|rs)\b/g,'').replace(/[^a-z0-9]/g,'')
export function analyse(headers) {
  const mapping={}, options={}
  for(const f of fields){
    const names=[f.key,...f.aliases,...aliases[f.key]].map(norm)
    const candidates=headers.flatMap((h,i)=>!h.includes('%') && names.includes(norm(h))?[String(i)]:[])
    options[f.key]=candidates
    if(candidates.length===1) mapping[f.key]=candidates[0]
  }
  return {mapping,options}
}
export const keys=fields.map(f=>f.key)
export function value(row,i,key,map,edits){
  const col=map[key]
  return edits[i+':'+key] ?? (col?.startsWith('fixed:') ? col.slice(6) : row[col] ?? '')
}
const quote=v=>'"'+String(v).replaceAll('"','""')+'"'
export function prepare(data,map,edits) {
  const rows=data.rows.map((row,i)=>{
    if(!row.length) return keys.map(()=> '')
    const values=keys.map(k=>value(row,i,k,map,edits))
    if(!values.some(v=>String(v).trim())) throw Error('Row '+(i+2)+' only contains unmapped values. Check the column selection or remove this row from your file.')
    return values
  })
  const csv=[keys,...rows].map(r=>r.map(quote).join(',')).join('\r\n')
  if(new Blob([csv]).size>10485760) throw Error('The mapped CSV is over 10 MB. Split it into smaller files keeping each order together.')
  return csv
}
export function explain(e){
  const code=e.response?.status
  if(code===413) return 'This upload is too large. Split the report by complete orders.'
  if(code===401 || code===403) return 'Access unavailable. Sign in again and check your role.'
  if(code===404) return 'Import service unavailable. Restart Flask and check the import routes.'
  if(code>=500) return 'The server could not validate this report. Check the Flask terminal and retry validation.'
  if(e.code==='ECONNABORTED' || e.code==='ERR_NETWORK') return 'Connection interrupted. Check Flask and try validation again.'
  const detail=e.response?.data?.error || e.response?.data?.message || e.message
  return typeof detail==='string'?detail:'Check the report format and try again.'
}
