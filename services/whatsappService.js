async function sendWhatsAppMessage(to, body) {
  if (!to || !body) {
    return { success: false, error: 'Missing recipient or message body' };
  }

  if (process.env.WHATSAPP_MODE !== 'twilio') {
    return {
      success: true,
      simulated: true,
      messageId: `SIM-${Date.now()}`
    };
  }

  const twilio = require('twilio');
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const message = await client.messages.create({
    from: process.env.TWILIO_WHATSAPP_FROM,
    to: to.startsWith('whatsapp:') ? to : `whatsapp:${to}`,
    body
  });

  return { success: true, messageId: message.sid };
}

function buildScanMessage({ studentName, status, busId, busLabel, time }) {
  const vehicle = busLabel || busId || 'assigned bus';
  return `${studentName} ${status} on ${vehicle} at ${time}.`;
}

module.exports = {
  sendWhatsAppMessage,
  buildScanMessage
};
