import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import itemTypeService from '../services/itemTypeService.js';

export const ITEM_TYPE_CONFIG_QUERY_KEY = ['item-type-config'];

/**
 * Loads the shared item type config once and caches it. Every page that renders a product,
 * stock or document form reads its fields, units and columns from here, so a change made in
 * the backend config reaches all of them.
 *
 *   const { itemTypes, getType, isLoading, error } = useItemTypeConfig();
 *   const slab = getType('SLAB');   // { label, colour, productFields, grn, ... }
 */
const useItemTypeConfig = () => {
  const query = useQuery({
    queryKey: ITEM_TYPE_CONFIG_QUERY_KEY,
    queryFn: async () => {
      const response = await itemTypeService.getConfig();
      if (!response?.success || !response.data) throw new Error('Could not load the item type configuration.');
      return response.data;
    },
    // The config only changes on deploy.
    staleTime: 10 * 60 * 1000,
  });

  const config = query.data || null;

  const getType = useCallback((itemType) => config?.types?.[itemType] || null, [config]);

  // Common product fields followed by the type's own fields.
  const getProductFields = useCallback(
    (itemType) => (config && config.types[itemType]
      ? [...config.common.productFields, ...config.types[itemType].productFields]
      : []),
    [config],
  );

  const typeOptions = useMemo(
    () => (config?.itemTypes || []).map((value) => ({
      value,
      label: config.types[value].label,
      icon: config.types[value].icon,
      colour: config.types[value].colour,
    })),
    [config],
  );

  return {
    config,
    itemTypes: config?.itemTypes || [],
    defaultItemType: config?.defaultItemType || 'TILES',
    typeOptions,
    getType,
    getProductFields,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
};

export default useItemTypeConfig;
