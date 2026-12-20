/** PENDING until the money is verified as received; only SUCCESS counts in finance. */
export enum DonationStatus {
  Pending = 'PENDING',
  Success = 'SUCCESS',
  Failed = 'FAILED',
}

export enum DonationPaymentMethod {
  /** Through the payment gateway's checkout. */
  Online = 'ONLINE',
  /** UPI transfer straight to the trust's account (recorded by staff). */
  Upi = 'UPI',
  BankTransfer = 'BANK_TRANSFER',
  Cheque = 'CHEQUE',
  Cash = 'CASH',
}

/** Methods recorded by staff rather than verified by the gateway. */
export const OFFLINE_PAYMENT_METHODS = [
  DonationPaymentMethod.Upi,
  DonationPaymentMethod.BankTransfer,
  DonationPaymentMethod.Cheque,
  DonationPaymentMethod.Cash,
] as const;
export type OfflinePaymentMethod = (typeof OFFLINE_PAYMENT_METHODS)[number];
