// Keep the adapter's own rules, but never block login on a remote font.
const { readFileSync } = require('node:fs');
const postcss = require('postcss');

module.exports = () => ({
  postcssPlugin: 'local-wallet-styles',
  AtRule: {
    'wallet-styles'(rule, { result }) {
      const file = require.resolve('@solana/wallet-adapter-react-ui/styles.css');
      const styles = postcss.parse(readFileSync(file, 'utf8'), { from: file });
      styles.walkAtRules('import', (entry) => entry.remove());
      result.messages.push({ type: 'dependency', file, plugin: 'local-wallet-styles' });
      rule.replaceWith(...styles.nodes);
    },
  },
});
