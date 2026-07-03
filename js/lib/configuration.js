// Port of src/lib/configuration.ts for the build-free SPA.
// Returns configuration-manual metadata (title/description/order/screenshot/slug) from the
// cached index, pre-sorted by `order`. Bodies are NOT in the index — js/pages/configuration.js
// fetches content/configuration/<slug>.html per render (see js/content.js).
import { getIndex } from '../content.js';

export function getConfigurationEntries() {
  return getIndex().configuration;
}
