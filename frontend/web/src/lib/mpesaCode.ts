import { Platform } from 'react-native';

// M-Pesa confirmation codes (e.g. UL1EM4OODR) mix letters and digits, and
// people read them aloud or retype them to match a payment. In Inter the
// letter O and the digit 0 look almost the same, so codes are set in the
// system monospace font, where 0 is slashed or dotted. Use this wherever a
// code is shown.
export const MPESA_CODE_FONT = Platform.select({
  web: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Roboto Mono", monospace',
  default: 'monospace',
}) as string;
