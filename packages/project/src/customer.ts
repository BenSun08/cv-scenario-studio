import { parseCustomer, parseCustomerPayload, type Customer } from '@cv/core';

const slot = 'name="cv-order" content="CV_CUSTOMER_DATA"';
export function assembleCustomer(template: string, data: Customer) {
  if (template.split(slot).length !== 2) throw new Error('Expected one customer data slot');
  const json = JSON.stringify(parseCustomer(data));
  const value = encodeURIComponent(json);
  if (JSON.stringify(parseCustomerPayload(value)) !== json) throw new Error('Customer payload round-trip failed');
  return template.replace(slot, 'name="cv-order" content="' + value + '"');
}
