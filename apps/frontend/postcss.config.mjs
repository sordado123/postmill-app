/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    [process.cwd() + '/wallet-styles.cjs']: {},
    '@tailwindcss/postcss': {},
  },
};

export default config;
