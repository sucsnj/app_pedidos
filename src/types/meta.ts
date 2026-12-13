export interface MetaState {
  monthlyGoal: number
  sellers: number
  consideredDays: number
  countedDays: number
  dailyRevenue: number[]
  bonusRevenue: number[]
}

export interface MetaHistoryEntry extends MetaState {
  id: string
  date: string
  createdAt: string
  updatedAt: string
}

export type MetaVariationDirection = 'improvement' | 'pressure' | 'on-track'

export interface MetaVariation {
  direction: MetaVariationDirection
  difference: number
}

export interface MetaMetrics {
  daysEntered: number
  daysLogged: number
  daysRemaining: number
  totalSold: number
  bonusTotal: number
  differenceToGoal: number
  goalReached: boolean
  progressPercentage: number
  plannedDailyGoal: number
  todayGoal: number
  sellerDailyGoal: number
  sellerTodayGoal: number
  averageDaily: number
  bestDay: number
  worstDay: number
  variation: MetaVariation
  projectedTotal: number
  projectedDifference: number
  daysMeetingGoal: number
  successRate: number
  averageDailyPerSeller: number
}
