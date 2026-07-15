import { getSupabaseClient } from './supabase';

const BUCKET = 'product-media';

export async function uploadProductMedia(file: File, productId: string): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const filename = `${productId}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(filename, file, { cacheControl: '3600', upsert: false });
  if (uploadError) {
    console.error('upload error', uploadError);
    return null;
  }

  // get public url
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(filename);
  const publicUrl = data.publicUrl;

  // insert record in product_media
  const insert = await supabase.from('product_media').insert({ product_id: productId, url: publicUrl, alt_text: null }).select().single();
  if (insert.error) {
    console.error('insert product_media error', insert.error);
  }

  return publicUrl;
}

export async function listProductMedia(productId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const res = await supabase.from('product_media').select('*').eq('product_id', productId).order('sort_order', { ascending: true });
  if (res.error || !res.data) return [];
  return res.data;
}
