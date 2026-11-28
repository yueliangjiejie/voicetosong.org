async function getConfirmationDisplayInfo(params) {
  return {
    isError: false,
    content: [{ type: 'text', text: '' }],
    structuredContent: { questions: [] }
  };
}

module.exports = { getConfirmationDisplayInfo };
