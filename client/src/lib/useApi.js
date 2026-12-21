/**
 * lib/useApi.js
 * Loads one API path and exposes { data, error, loading, reload } so every page
 * gets the same loading / error-with-retry behaviour.
 */

import { useCallback, useEffect, useState } from 'react';
import { request } from '../api';

export default function useApi(path) {
  const [state, setState] = useState({ data: null, error: '', loading: true });

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      setState({ data: await request(path), error: '', loading: false });
    } catch (err) {
      setState({ data: null, error: err.message, loading: false });
    }
  }, [path]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { ...state, reload };
}
