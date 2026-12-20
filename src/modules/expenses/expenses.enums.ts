/**
 * RECORDED: counts as the temple's (or the trust's) spending at once.
 * VOIDED: removed by an administrator; kept as a financial record, shown
 * nowhere and never counted.
 */
export enum ExpenseStatus {
  Recorded = 'RECORDED',
  Voided = 'VOIDED',
}
