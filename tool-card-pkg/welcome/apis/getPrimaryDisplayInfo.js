async function getPrimaryDisplayInfo(params) {
  return {
    isError: false,
    content: [{ type: 'text', text: '' }],
    structuredContent: {}
  };
}

module.exports = { getPrimaryDisplayInfo };
