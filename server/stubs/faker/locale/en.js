/** The SDK looks its generators up when it loads. Using one is an error. */
const generator = new Proxy(
  function () {
    throw new Error('Random Postman values are not supported');
  },
  { get: () => generator },
);

module.exports = generator;
