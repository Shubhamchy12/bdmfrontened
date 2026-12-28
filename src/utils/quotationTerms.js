// Standard terms printed on every quotation (PDF, print and email).
// Keep in sync with BDMTILES-Backend/config/quotationTerms.js.
export const QUOTATION_TERMS = [
  'Prices are valid till the validity date mentioned on this quotation and are subject to change after that date.',
  'Unloading of material at the site must be arranged by the client.',
  'No return, exchange, change or alteration is allowed on any material once the order is placed. Kindly check the items and quantities carefully before placing the order.',
  'We are not responsible for shortage or breakage of material once it leaves our warehouse premises. In tiles, 2% to 3% damage can be expected during transit and handling, which is not in the company\'s scope. Such pieces can be used for cutting, skirting and wastage.',
  'Slight variation in shade, tone and size between batches is a natural feature of tiles and is not a manufacturing defect. Please buy the full quantity from the same batch, with 5% to 10% extra for cutting and wastage.',
  'No complaints will be entertained once the tiles are laid. All complaints must be brought to the company\'s notice before laying / installation. Once the material is installed, it is treated as inspected and approved by the customer.',
  'For tile installation, please use spacers and follow standard installation practice. The company is not responsible for problems caused by improper installation, adhesive or site conditions.',
  'Delivery dates are approximate and depend on stock and transport availability.',
  'All disputes are subject to Bangalore jurisdiction only.',
];

// Old default text that the standard terms now cover.
const OLD_DEFAULTS = ['prices are subject to change.', 'prices are subject to change'];

// Terms typed on a single quotation, printed under the standard terms.
export function extraQuotationTerms(text) {
  const value = String(text || '').trim();
  if (!value || OLD_DEFAULTS.includes(value.toLowerCase())) return '';
  return value;
}
