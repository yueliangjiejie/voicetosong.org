async function getCustomDisplayInfo(params) {
  return {
    isError: false,
    content: [{ type: 'text', text: '' }],
    structuredContent: {}
  };
}

module.exports = { getCustomDisplayInfo };
