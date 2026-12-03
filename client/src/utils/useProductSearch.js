import { useEffect, useRef } from 'react';
import { trackProductEvent } from './productAnalytics';

export function useProductSearch(query, products, surface) {
  const lastQuery = useRef('');
  useEffect(() => {
    const search = query.trim().toLowerCase();
    if (!search) {
      lastQuery.current = '';
      return;
    }
    if (search === lastQuery.current) return;
    const timer = window.setTimeout(() => {
      lastQuery.current = search;
      const matches = products.filter(p => typeof p.name === 'string' && p.name.toLowerCase().includes(search));
      const [match] = matches.length === 1 ? matches : [];
      trackProductEvent('Product Searched', {
        product_id: match ? String(match.id) : undefined,
        product_category: match?.category, result_count: matches.length, query_length: search.length, surface
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [query, products, surface]);
}
