export interface MetaState {
  monthlyGoal: number
  sellers: number
  consideredDays: number
  dailyRevenue: number[]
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
  daysLogged: number
  daysRemaining: number
  totalSold: number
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

export interface MetaBackup {
  app: string
  version: number
  exportedAt: string
  state: MetaState
  history: MetaHistoryEntry[]
}
