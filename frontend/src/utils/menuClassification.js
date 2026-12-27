export function classifyMenu(items = []) {

  const soldItems = items.filter(
    item => Number(item.units_sold) > 0
  )

  if (!soldItems.length) return {
    items: [],
    popularityThreshold: 0,
    profitThreshold: 0,
  }

  const totalUnits = soldItems.reduce(
    (sum, item) => sum + Number(item.units_sold),
    0
  )

  const totalProfit = soldItems.reduce(
    (sum, item) =>
      sum + Number(item.contribution_profit),
    0
  )

  const popularityThreshold =
    totalUnits / soldItems.length

  const profitThreshold =
    totalProfit / totalUnits

  const result = soldItems.map(item => {

    const units = Number(item.units_sold)

    const profitPerUnit =
      Number(item.contribution_profit) / units

    const popular = units >= popularityThreshold
    const profitable = profitPerUnit >= profitThreshold

    const classification = popular
      ? profitable ? 'Star' : 'Plowhorse'
      : profitable ? 'Puzzle' : 'Low performer'

    return {
      ...item,
      units,
      profitPerUnit,
      classification,
    }
  })

  return {
    items: result,
    popularityThreshold,
    profitThreshold,
  }
}
