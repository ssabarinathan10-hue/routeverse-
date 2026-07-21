async function sendPushNotification({ topic, title, body, data = {} }) {
  return {
    success: true,
    simulated: true,
    messageId: `PUSH-${Date.now()}`,
    topic,
    title,
    body,
    data,
    timestamp: new Date().toISOString()
  };
}

module.exports = {
  sendPushNotification
};
