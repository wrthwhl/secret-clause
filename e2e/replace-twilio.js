// Loads fake-twilio.js wherever the app asks for twilio.
export const resolve = (name, context, next) =>
  name === 'twilio' ? { url: new URL('./fake-twilio.js', import.meta.url).href, shortCircuit: true } : next(name, context);
