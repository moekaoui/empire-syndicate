/** Provisional economic parameters. Monetary values are integer cents. */
export const tuning = {
  openingOrders: { units: 24, slots: 3, award: 150_000 },
  startingCash: 2_500_000,
  cycleMs: 90_000,
  offlineHours: 24,
  freight: {
    standardBps: 100,
    overflowBps: 5_200,
    automaticShare: 72,
    // Daily standard freight per resource is denominated at its base quote.
    hubs: [
      { cost: 0, routeValue: 1_750_000, networkValue: 4_600_000, storage: 0 },
      { cost: 2_400_000, routeValue: 1_850_000, networkValue: 5_200_000, storage: 200 },
      { cost: 6_500_000, routeValue: 1_950_000, networkValue: 5_900_000, storage: 400 },
      { cost: 15_500_000, routeValue: 2_100_000, networkValue: 7_300_000, storage: 700 },
      { cost: 31_000_000, routeValue: 2_300_000, networkValue: 9_200_000, storage: 1100 },
      { cost: 55_000_000, routeValue: 2_450_000, networkValue: 12_500_000, storage: 1600 },
    ],
  },
  automation: { interval: 300_000, reserve: 100_000, defaultBuy: 30, defaultSell: 60, defaultBudget: 100_000 },
  warehouse: { base: 500, perPlot: 100 },
  upgrades: {
    throughputPercent: [100, 160, 210, 252, 290, 324, 354, 382, 408, 432],
    nextCostPercent: [65, 100, 150, 215, 295, 390, 505, 635, 790],
    maintenancePerLevel: 5,
  },
  labor: { overtimeCrew: 125, overtimeWages: 170, overtimeWear: 4, standardWear: 2, reducedWear: 1 },
  maintenance: { autoRepairCondition: 550, impairedCondition: 500, minimumCondition: 200, repairDivisor: 12_000 },
  bank: { min: 100_000, baseCredit: 800_000, max: 10_000_000, collateralPercent: 35, feePercent: 2,
    ratesBps: { 3: 100, 7: 125, 14: 155 }, legacyBps: 100, recoveryCash: 800_000, restartReserve: 20_000 },
  landPrices: [650_000, 2_400_000, 6_000_000, 13_000_000, 27_000_000, 51_000_000] as const,
  market: { epochMs: 300_000, midpointVariation: 6, spread: 6 },
  resources: {
    logs: 1550, lumber: 3800, ironOre: 2600, coal: 1950, steel: 7450, grain: 1150, food: 3400, energy: 2600,
  },
  businesses: {
    logging: { construction: 250_000, wages: 2300, maintenance: 800, power: 70, inputs: {}, output: { resource: 'logs', quantity: 6 } },
    sawmill: { construction: 460_000, wages: 3000, maintenance: 1000, power: 150, inputs: { logs: 6 }, output: { resource: 'lumber', quantity: 6 } },
    ironMine: { construction: 350_000, wages: 3000, maintenance: 1300, power: 180, inputs: {}, output: { resource: 'ironOre', quantity: 5 } },
    coalMine: { construction: 310_000, wages: 2600, maintenance: 1000, power: 130, inputs: {}, output: { resource: 'coal', quantity: 6 } },
    steelMill: { construction: 650_000, wages: 3300, maintenance: 1200, power: 180, inputs: { ironOre: 5, coal: 4 }, output: { resource: 'steel', quantity: 5 } },
    farm: { construction: 270_000, wages: 2200, maintenance: 900, power: 60, inputs: {}, output: { resource: 'grain', quantity: 8 } },
    foodPlant: { construction: 510_000, wages: 3000, maintenance: 1200, power: 150, inputs: { grain: 8 }, output: { resource: 'food', quantity: 7 } },
    powerPlant: { construction: 410_000, wages: 3100, maintenance: 1500, power: 0, inputs: { coal: 5 }, output: { resource: 'energy', quantity: 7 } },
  },
} as const

export const legacyConstruction = {
  logging: 300_000, sawmill: 480_000, ironMine: 420_000, coalMine: 360_000,
  steelMill: 690_000, farm: 320_000, foodPlant: 490_000, powerPlant: 410_000,
} as const

export const legacyLandPrices = [650_000, 3_000_000, 7_500_000, 16_000_000, 32_000_000, 60_000_000] as const
