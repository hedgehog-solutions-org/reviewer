// WHY: every repository's rules are at this address, so a link needs nothing but the address.
const rulesUrl = (address: string): string => `${address}/v1/rules`;

export default rulesUrl;
