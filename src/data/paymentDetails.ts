import mpesaLogo from '@/assets/payments/mpesa.png';
import mixxLogo from '@/assets/payments/mixx-by-yas.svg';

/** Where Impact Business Awards registration payments are made. */
export const PAYMENT_ACCOUNT_NAME = 'Impact Advisory (T) Ltd';

/** Who to call about a payment problem. */
export const PAYMENT_SUPPORT_PHONES = [
  { display: '0753 111 176', tel: '+255753111176' },
  { display: '0784 242 486', tel: '+255784242486' },
] as const;

export const MOBILE_MONEY_PAYBILLS = [
  { network: 'M-Pesa', number: '5754692', logo: mpesaLogo },
  { network: 'Mixx by Yas', number: '43942130', logo: mixxLogo },
] as const;
