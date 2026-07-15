import type { CatalogData, Category, Product, ProductVariant } from '../types';

export const fallbackCatalog: CatalogData = {
  store: {
    id: 'local-store',
    slug: 'shein-pol',
    name: 'SHEIN.POL',
    description: 'Catálogo editable de demostración.',
    contact_name: 'Paola Valarezo T.',
    instagram: '@shein.pol',
    whatsapp: '0959161145',
    login_color: '#6cd1da',
    catalog_color: '#f1d4ca',
    text_color: '#111111',
    surface_color: '#ffffff',
    background_color: '#ffffff'
  },
  categories: [
    {
      id: 'skin',
      store_id: 'local-store',
      name: 'Skincare',
      description: 'Base de demostracion hasta conectar Supabase.',
      sort_order: 1
    },
    {
      id: 'beauty',
      store_id: 'local-store',
      name: 'Make Up',
      description: 'Ejemplo local editable.',
      sort_order: 2
    }
  ] satisfies Category[],
  products: [
    {
      id: 'p1',
      store_id: 'local-store',
      category_id: 'skin',
      name: 'Heartleaf Pore Control Cleansing Oil',
      brand: 'Anua',
      description: 'Producto ejemplo para la vista administrativa.',
      image_url: null,
      active: true,
      sort_order: 1,
      product_variants: [
        {
          id: 'v1',
          product_id: 'p1',
          title: '200 ML',
          price: 28,
          details: {},
          sort_order: 1
        } satisfies ProductVariant
      ]
    }
  ] satisfies Product[]
};
