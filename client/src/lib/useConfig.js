/**
 * lib/useConfig.js
 * Loads /api/sponsorship/config once per page load and shares it between components.
 */

import { useEffect, useState } from 'react';
import { request } from '../api';

let cached = null;

export default function useConfig() {
  const [config, setConfig] = useState(cached);
  useEffect(() => {
    if (cached) return;
    request('/sponsorship/config')
      .then((data) => {
        cached = data;
        setConfig(data);
      })
      .catch(() => {}); // pages fall back to raw enum keys
  }, []);
  return config;
}
