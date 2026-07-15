export type StoreProfile = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  contact_name: string | null;
  instagram: string | null;
  whatsapp: string | null;
  login_color: string;
  catalog_color: string;
  text_color: string;
  surface_color: string;
  background_color: string;
};

export type Category = {
  id: string;
  store_id: string;
  name: string;
  description: string | null;
  sort_order: number;
};

export type VariantDetails = Record<string, string>;

export type ProductVariant = {
  id: string;
  product_id: string;
  title: string | null;
  price: number;
  details: VariantDetails;
  sort_order: number;
};

export type ProductMedia = {
  id: string;
  product_id: string;
  url: string;
  alt_text: string | null;
  sort_order: number;
};

export type Product = {
  id: string;
  store_id: string;
  category_id: string | null;
  name: string;
  brand: string;
  description: string | null;
  image_url: string | null;
  active: boolean;
  sort_order: number;
  product_variants?: ProductVariant[];
  product_media?: ProductMedia[];
};

export type CatalogData = {
  store: StoreProfile | null;
  categories: Category[];
  products: Product[];
};
