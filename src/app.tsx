import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from 'react';
import { uploadProductMedia } from './lib/storage';
import { getSupabaseClient } from './lib/supabase';
import { fallbackCatalog } from './lib/catalog';
import type { CatalogData, Category, Product, ProductMedia, ProductVariant, StoreProfile } from './types';
import imageCompression from 'browser-image-compression';

type EditorMode = 'preview' | 'products' | 'categories' | 'appearance' | 'store';

function applyAdminTheme(store: StoreProfile | null) {
  const palette = store ?? fallbackCatalog.store!;
  const root = document.documentElement.style;
  root.setProperty('--page-bg', '#ffffff');
  root.setProperty('--surface-bg', '#ffffff');
  root.setProperty('--text-color', '#111111');
  root.setProperty('--brand-color', palette.login_color || '#6cd1da');
  root.setProperty('--focus-color', palette.login_color || '#6cd1da');
}

async function loadCatalog(): Promise<CatalogData> {
  const supabase = getSupabaseClient();

  if (!supabase) {
    return fallbackCatalog;
  }

  const [
    { data: store },
    { data: categories },
    { data: products },
    { data: variants },
    { data: media },
  ] = await Promise.all([
    supabase.from('stores').select('*').eq('slug', 'shein-pol').single(),
    supabase.from('categories').select('*').order('sort_order', { ascending: true }),
    supabase.from('products').select('*').order('sort_order', { ascending: true }),
    supabase.from('product_variants').select('*').order('sort_order', { ascending: true }),
    supabase.from('product_media').select('*').order('sort_order', { ascending: true }),
  ]);
  if (!store || !categories || !products || !variants || !media) {
    return fallbackCatalog;
  }

  const storeData = store as StoreProfile;
  const categoriesData = categories as Category[];
  const productsData = products as Product[];
  const variantsData = variants as ProductVariant[];
  const mediaData = media as ProductMedia[];
  const variantsByProduct = new Map<string, ProductVariant[]>();
  variantsData.forEach((variant: ProductVariant) => {
    const current = variantsByProduct.get(variant.product_id) ?? [];
    current.push(variant);
    variantsByProduct.set(variant.product_id, current);
  });

  const mediaByProduct = new Map<string, ProductMedia[]>();
  mediaData.forEach((m: ProductMedia) => {
    const cur = mediaByProduct.get(m.product_id) ?? [];
    cur.push(m);
    mediaByProduct.set(m.product_id, cur);
  });

  return {
    store: storeData,
    categories: categoriesData,
    products: productsData.map((product: Product) => ({
      ...product,
      product_variants: variantsByProduct.get(product.id) ?? [],
      product_media: mediaByProduct.get(product.id) ?? []
    }))
  };
}

function groupByCategory(categories: Category[], products: Product[]) {
  return categories
    .map((category) => ({
      category,
      products: products.filter((product) => product.category_id === category.id)
    }))
    .filter((group) => group.products.length > 0);
}

function getProductImage(product: Product) {
  return product.product_media?.[0]?.url ?? product.image_url ?? null;
}

function getLowestPrice(product: Product) {
  const lowest = product.product_variants?.reduce(
    (accumulator: number, variant: ProductVariant) => Math.min(accumulator, variant.price),
    Number.POSITIVE_INFINITY
  );
  return typeof lowest === 'number' ? lowest : Number.POSITIVE_INFINITY;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(value);
}

function emptyProduct(storeId: string, categoryId: string | null): Product {
  return {
    id: '',
    store_id: storeId,
    category_id: categoryId,
    name: '',
    brand: '',
    description: '',
    image_url: '',
    active: true,
    sort_order: 0,
    product_variants: [],
    product_media: []
  };
}

export default function App() {
  const supabase = getSupabaseClient();
  const [sessionReady, setSessionReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [data, setData] = useState<CatalogData>(fallbackCatalog);
  const [mode, setMode] = useState<EditorMode>('preview');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [categoryForm, setCategoryForm] = useState({ id: '', name: '', description: '', sort_order: 0 });
  const [productForm, setProductForm] = useState<Product>(emptyProduct(fallbackCatalog.store!.id, null));
  const [storeForm, setStoreForm] = useState<StoreProfile>(fallbackCatalog.store!);

  useEffect(() => {
    applyAdminTheme(data.store);
  }, [data.store]);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        if (supabase) {
          const {
            data: { session }
          } = await supabase.auth.getSession();
          if (!mounted) {
            return;
          }
          setAuthenticated(Boolean(session));
        }

        const catalog = await loadCatalog();
        if (!mounted) {
          return;
        }

        setData(catalog);
        setStoreForm(catalog.store ?? fallbackCatalog.store!);
        // setProductForm(emptyProduct(catalog.store?.id ?? fallbackCatalog.store!.id, catalog.categories[0]?.id ?? null));
      } finally {
        if (mounted) {
          setSessionReady(true);
          setLoading(false);
        }
      }
    }

    void bootstrap();

    return () => {
      mounted = false;
    };
  }, [supabase]);

  const activeProductGroups = useMemo(() => groupByCategory(data.categories, data.products.filter((product) => product.active)), [data.categories, data.products]);
  const inactiveProductGroups = useMemo(() => groupByCategory(data.categories, data.products.filter((product) => !product.active)), [data.categories, data.products]);
  const selectedProduct = useMemo(
    () => data.products.find((product) => product.id === editingProductId) ?? null,
    [data.products, editingProductId]
  );

  function startEditingProduct(product?: Product) {
    if (!product) {
      const storeId = data.store?.id ?? fallbackCatalog.store!.id;
      const categoryId = data.categories[0]?.id ?? null;
      setEditingProductId(null);
      setProductForm(emptyProduct(storeId, categoryId));
      setProductModalOpen(true);
      return;
    }

    setEditingProductId(product.id);
    setProductForm({
      ...product,
      product_variants: product.product_variants ?? [],
      product_media: product.product_media ?? []
    });
    setProductModalOpen(true);
  }

  function closeProductModal() {
    setProductModalOpen(false);
    setEditingProductId(null);
  }

  async function handleLogin(event: FormEvent) {
    event.preventDefault();

    if (!supabase) {
      setAuthenticated(true);
      return;
    }

    const result = await supabase.auth.signInWithPassword({ email, password });
    if (result.error) {
      setAuthError(result.error.message);
      return;
    }

    setAuthenticated(true);
    setAuthError(null);
  }

  async function refreshCatalog() {
    const catalog = await loadCatalog();
    setData(catalog);
    setStoreForm(catalog.store ?? fallbackCatalog.store!);
  }

  async function saveCategory() {
    if (!supabase) {
      return;
    }

    const payload = {
      store_id: data.store?.id ?? fallbackCatalog.store!.id,
      name: categoryForm.name,
      description: categoryForm.description || null,
      sort_order: Number(categoryForm.sort_order) || 0
    };

    if (categoryForm.id) {
      await supabase.from('categories').update(payload).eq('id', categoryForm.id);
    } else {
      await supabase.from('categories').insert(payload);
    }

    setCategoryForm({ id: '', name: '', description: '', sort_order: 0 });
    await refreshCatalog();
  }

  async function saveProduct(keepOpen = false): Promise<string | null> {
    if (!supabase) {
      return null;
    }

    const payload = {
      store_id: data.store?.id ?? fallbackCatalog.store!.id,
      category_id: productForm.category_id,
      name: productForm.name,
      brand: productForm.brand,
      description: productForm.description || null,
      image_url: productForm.image_url || null,
      active: productForm.active,
      sort_order: Number(productForm.sort_order) || 0
    };

    const response = productForm.id
      ? await supabase.from('products').update(payload).eq('id', productForm.id).select().single()
      : await supabase.from('products').insert(payload).select().single();

    if (response.error || !response.data) {
      return null;
    }

    const productId = response.data.id as string;
    if (productForm.product_variants?.length) {
      const variantsPayload = productForm.product_variants.map((variant, index) => ({
        id: variant.id || undefined,
        product_id: productId,
        title: variant.title,
        price: Number(variant.price) || 0,
        details: variant.details ?? {},
        sort_order: index + 1
      }));
      await supabase.from('product_variants').upsert(variantsPayload);
    }

    if (keepOpen) {
      setEditingProductId(productId);
      setProductForm((current) => ({ ...current, id: productId }));
    } else {
      setProductForm(emptyProduct(data.store?.id ?? fallbackCatalog.store!.id, data.categories[0]?.id ?? null));
      closeProductModal();
    }
    await refreshCatalog();
    return productId;
  }

  async function handleUploadFile(file: File) {
    if (!supabase) return;

    // 1.  CORRECCIÓN CLAVE: Si el id está vacío o no existe, guardamos primero el producto
    const productId = productForm.id.trim() !== '' 
      ? productForm.id 
      : await saveProduct(true);

    if (!productId) {
      console.error("No se pudo obtener o crear un ID de producto válido.");
      return;
    }
    const oldImageUrl = productForm.image_url;
    if (oldImageUrl?.includes(supabase.storage.from('product-media').getPublicUrl('').data.publicUrl)) {
      // Extraemos la ruta relativa del archivo viejo dentro del bucket
      const oldPath = getStoragePathFromUrl(oldImageUrl, 'product-media');
      
      if (oldPath) {
        console.log(`Intentando borrar archivo viejo del bucket: ${oldPath}`);
        const { error: deleteStorageError } = await supabase.storage
          .from('product-media')
          .remove([oldPath]);

        if (deleteStorageError) {
          console.error("No se pudo borrar el archivo anterior del storage:", deleteStorageError.message);
        } else {
          console.log("Archivo anterior borrado con éxito del Storage.");
        }
      }
    }
    const opcionesCompresion = {
      maxSizeMB: 1,            // Tamaño máximo aproximado (1 MB es ideal para excelente calidad, puedes bajarlo a 0.5 si quieres que pese menos)
      maxWidthOrHeight: 1080,  // Redimensiona la imagen a un máximo de 1080px (suficiente para pantallas web y móviles)
      useWebWorker: true,      // Utiliza hilos de procesamiento en segundo plano para no congelar la pantalla
    };
    try {
      console.log(`Tamaño original del archivo: ${(file.size / 1024 / 1024).toFixed(2)} MB`);
    
      const archivoComprimido = await imageCompression(file, opcionesCompresion);
      
      console.log(`Tamaño después de comprimir: ${(archivoComprimido.size / 1024 / 1024).toFixed(2)} MB`);
      // 2. Subimos el archivo físico al Storage de Supabase
      const url = await uploadProductMedia(archivoComprimido, productId);
      
      if (url) {
        await supabase
          .from('product_media')
          .delete()
          .eq('product_id', productId);
        // 3. Insertamos la relación en la tabla 'product_media' para que persista
        const { error: mediaError } = await supabase
          .from('product_media')
          .insert({
            product_id: productId,
            url: url,
            alt_text: productForm.name || null,
            sort_order: 1
            // (productForm.product_media?.length ?? 0) + 1 // TAMAÑO EN BUCKET MÁS 1
          });

        if (mediaError) {
          console.error("Error al guardar en product_media:", mediaError.message);
        }

        // 4. Actualizamos también la propiedad 'image_url' en la tabla de productos
        const { error: productError } = await supabase
          .from('products')
          .update({ image_url: url })
          .eq('id', productId);

        if (productError) {
          console.error("Error al actualizar image_url en products:", productError.message);
        }

        // 5. Actualizamos el estado local de React para mantener la interfaz sincronizada
        setProductForm((current) => ({
          ...current,
          id: productId,
          image_url: url,
          product_media: [
            ...(current.product_media ?? []),
            { id: `local-${Date.now()}`, product_id: productId, url, alt_text: null, sort_order: 0 }
          ]
        }));

        // 6. Recargamos todo el catálogo desde Supabase para verificar que se guardó correctamente
        await refreshCatalog();
      } else {
        console.error("El Storage de Supabase no retornó una URL válida.");
      }
    } catch (error) {
      console.error("Error durante el proceso de subida:", error);
    }
  }

  async function deactivateProduct(productId: string) {
    if (!supabase) return;
    await supabase.from('products').update({ active: false }).eq('id', productId);
    await refreshCatalog();
  }

  async function activateProduct(productId: string) {
    if (!supabase) return;
    await supabase.from('products').update({ active: true }).eq('id', productId);
    await refreshCatalog();
  }

  async function deleteProduct(productId: string) {
    if (!supabase) return;
    await supabase.from('products').delete().eq('id', productId);
    await refreshCatalog();
  }
  function getStoragePathFromUrl(url: string, bucketName: string = 'product-media'): string | null {
    try {
      // Buscamos dónde empieza el nombre del bucket en la URL para cortar el string desde ahí
      const searchString = `/${bucketName}/`;
      const index = url.indexOf(searchString);
      if (index === -1) return null;
      
      // Retornamos todo lo que está después de '/product-media/'
      return decodeURIComponent(url.substring(index + searchString.length));
    } catch {
      return null;
    }
  }
  async function saveStore() {
    if (!supabase) {
      return;
    }

    await supabase.from('stores').update(storeForm).eq('id', storeForm.id);
    await refreshCatalog();
  }

  function renderProductGroups(groups: Array<{ category: Category; products: Product[] }>, status: 'active' | 'inactive') {
    if (groups.length === 0) {
      return (
        <div className="panel">
          <p>No hay productos {status === 'active' ? 'activos' : 'inactivos'} para mostrar.</p>
        </div>
      );
    }

    return (
      <div className="admin-sections">
        {groups.map(({ category, products }) => (
          <details key={category.id} className="admin-category" open>
            <summary className="admin-category-summary">
              <div>
                <p className="eyebrow">{status === 'active' ? 'Catálogo' : 'Inactivos'}</p>
                <h2>{category.name}</h2>
                {category.description ? <p className="category-copy">{category.description}</p> : null}
              </div>
              <span className="category-pill">{products.length} productos</span>
            </summary>

            <div className="admin-grid">
              {products.map((product) => {
                const image = getProductImage(product);
                const lowestPrice = getLowestPrice(product);
                const inactiveBadge = status === 'inactive' ? <span className="status-pill status-pill-inactive">Inactivo</span> : null;

                return (
                  <article key={product.id} className="admin-card">
                    <div className="card-image" aria-hidden="true">
                      {image ? <img src={image} alt={product.name} /> : <span>{product.brand}</span>}
                    </div>
                    <div className="admin-card-body">
                      <div className="admin-card-top">
                        <p className="card-category">{category.name}</p>
                        {inactiveBadge}
                      </div>
                      <h3>{product.name}</h3>
                      <p className="card-brand">{product.brand}</p>
                      <p className="admin-card-copy">{product.description ?? 'Sin descripción'}</p>
                      <div className="card-footer">
                        <strong>{Number.isFinite(lowestPrice) ? `Desde ${formatCurrency(lowestPrice)}` : 'Consultar precio'}</strong>
                      </div>
                      <div className="admin-card-actions">
                        <button type="button" className="secondary" onClick={() => startEditingProduct(product)}>
                          Editar
                        </button>
                        {status === 'active' ? (
                          <button type="button" className="secondary" onClick={() => void deactivateProduct(product.id)}>
                            Desactivar
                          </button>
                        ) : (
                          <>
                            <button type="button" className="secondary" onClick={() => void activateProduct(product.id)}>
                              Activar
                            </button>
                            <button type="button" className="danger" onClick={() => void deleteProduct(product.id)}>
                              Eliminar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </details>
        ))}
      </div>
    );
  }

  if (!sessionReady || loading) {
    return <main className="app-frame"><div className="login-card">Cargando admin...</div></main>;
  }

  if (!authenticated) {
    return (
      <main className="app-frame login-page">
        <section className="login-card">
          <p className="eyebrow">SHEIN.POL ADMIN</p>
          <h1>Inicio de sesion</h1>
          <p>El acceso se controla con Supabase Auth creado manualmente.</p>
          <form onSubmit={handleLogin} className="login-form">
            <input value={email} onChange={(event: ChangeEvent<HTMLInputElement>) => setEmail(event.target.value)} type="email" placeholder="Correo" />
            <input value={password} onChange={(event: ChangeEvent<HTMLInputElement>) => setPassword(event.target.value)} type="password" placeholder="Contraseña" />
            {authError ? <div className="alert">{authError}</div> : null}
            <button type="submit">Entrar</button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="dashboard">
      <aside className="sidebar">
        <div className="brand-box">
          <span>SHEIN.POL</span>
          <strong>Admin</strong>
        </div>
        {(['preview', 'products', 'categories', 'appearance', 'store'] as EditorMode[]).map((item) => {
          const label = item === 'preview' ? 'Catálogo' : item === 'products' ? 'Inactivos' : item === 'categories' ? 'Categorías' : item === 'appearance' ? 'Apariencia' : 'Tienda';
          return (
            <button key={item} className={mode === item ? 'nav-item nav-item-active' : 'nav-item'} onClick={() => setMode(item)}>
              {label}
            </button>
          );
        })}
      </aside>

      <section className="content">
        {mode === 'preview' ? (
          <div className="editor-stack">
            <div className="panel panel-header">
              <div>
                <h2>Catálogo activo</h2>
                <p>Tarjetas por categoría con edición en modal y botón para desactivar.</p>
              </div>
              <button type="button" className="primary" onClick={() => startEditingProduct()}>
                Nuevo producto
              </button>
            </div>
            {renderProductGroups(activeProductGroups, 'active')}
          </div>
        ) : null}

        {mode === 'products' ? (
          <div className="editor-stack">
            <div className="panel panel-header">
              <div>
                <h2>Inactivos</h2>
                <p>Estos productos no aparecen en el catálogo público. Aquí puedes activarlos o eliminarlos.</p>
              </div>
            </div>
            {renderProductGroups(inactiveProductGroups, 'inactive')}
          </div>
        ) : null}

        {mode === 'categories' ? (
          <div className="editor-grid single-col">
            <div className="panel">
              <h2>Categorías</h2>
              <div className="list">
                {data.categories.map((category: Category) => (
                  <button
                    key={category.id}
                    className="list-row"
                    onClick={() => setCategoryForm({ id: category.id, name: category.name, description: category.description ?? '', sort_order: category.sort_order })}
                  >
                    <span>{category.name}</span>
                    <small>{category.description}</small>
                  </button>
                ))}
              </div>
            </div>
            <div className="panel">
              <h3>Editor de categoría</h3>
              <div className="field-grid">
                <input value={categoryForm.name} onChange={(event: ChangeEvent<HTMLInputElement>) => setCategoryForm({ ...categoryForm, name: event.target.value })} placeholder="Nombre" />
                <input value={String(categoryForm.sort_order)} onChange={(event: ChangeEvent<HTMLInputElement>) => setCategoryForm({ ...categoryForm, sort_order: Number(event.target.value) })} type="number" placeholder="Orden" />
                <textarea value={categoryForm.description} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setCategoryForm({ ...categoryForm, description: event.target.value })} placeholder="Descripcion" />
              </div>
              <button className="primary" onClick={() => void saveCategory()}>Guardar categoría</button>
            </div>
          </div>
        ) : null}

        {mode === 'appearance' ? (
          <div className="editor-grid single-col">
            <div className="panel">
              <h2>Apariencia</h2>
              <div className="field-grid">
                <label>
                  Color login
                  <input value={storeForm.login_color} onChange={(event: ChangeEvent<HTMLInputElement>) => setStoreForm({ ...storeForm, login_color: event.target.value })} type="color" />
                </label>
                <label>
                  Color catalogo
                  <input value={storeForm.catalog_color} onChange={(event: ChangeEvent<HTMLInputElement>) => setStoreForm({ ...storeForm, catalog_color: event.target.value })} type="color" />
                </label>
                <label>
                  Color texto
                  <input value={storeForm.text_color} onChange={(event: ChangeEvent<HTMLInputElement>) => setStoreForm({ ...storeForm, text_color: event.target.value })} type="color" />
                </label>
                <label>
                  Fondo
                  <input value={storeForm.background_color} onChange={(event: ChangeEvent<HTMLInputElement>) => setStoreForm({ ...storeForm, background_color: event.target.value })} type="color" />
                </label>
              </div>
              <button className="primary" onClick={() => void saveStore()}>Guardar apariencia</button>
            </div>
          </div>
        ) : null}

        {mode === 'store' ? (
          <div className="editor-grid single-col">
            <div className="panel">
              <h2>Datos de la tienda</h2>
              <div className="field-grid">
                <input value={storeForm.name} onChange={(event: ChangeEvent<HTMLInputElement>) => setStoreForm({ ...storeForm, name: event.target.value })} placeholder="Nombre" />
                <input value={storeForm.contact_name ?? ''} onChange={(event: ChangeEvent<HTMLInputElement>) => setStoreForm({ ...storeForm, contact_name: event.target.value })} placeholder="Vendedora" />
                <input value={storeForm.instagram ?? ''} onChange={(event: ChangeEvent<HTMLInputElement>) => setStoreForm({ ...storeForm, instagram: event.target.value })} placeholder="Instagram" />
                <input value={storeForm.whatsapp ?? ''} onChange={(event: ChangeEvent<HTMLInputElement>) => setStoreForm({ ...storeForm, whatsapp: event.target.value })} placeholder="WhatsApp" />
                <textarea value={storeForm.description ?? ''} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setStoreForm({ ...storeForm, description: event.target.value })} placeholder="Descripcion" />
              </div>
              <button className="primary" onClick={() => void saveStore()}>Guardar datos</button>
            </div>
          </div>
        ) : null}

        {productModalOpen ? (
          <div className="modal-backdrop" onClick={closeProductModal}>
            <div className="editor-modal" onClick={(event) => event.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <p className="eyebrow">{selectedProduct ? 'Editar producto' : 'Nuevo producto'}</p>
                  <h2>{productForm.name || 'Producto'}</h2>
                </div>
                <button type="button" className="secondary" onClick={closeProductModal}>
                  Cerrar
                </button>
              </div>

              <div className="modal-grid">
                <div className="modal-media">
                  <div className="modal-preview">
                    {getProductImage(productForm) ? <img src={getProductImage(productForm) ?? ''} alt={productForm.name || 'Producto'} /> : <span>{productForm.brand || 'SHEIN.POL'}</span>}
                  </div>
                  <label className="upload-field">
                    Subir foto
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(event: ChangeEvent<HTMLInputElement>) => {
                        const file = event.target.files?.[0];
                        if (file) void handleUploadFile(file);
                      }}
                    />
                  </label>
                  <input
                    value={productForm.image_url ?? ''}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => setProductForm({ ...productForm, image_url: event.target.value })}
                    placeholder="URL de imagen"
                  />
                  <label className="toggle-row">
                    <input
                      checked={productForm.active}
                      onChange={(event: ChangeEvent<HTMLInputElement>) => setProductForm({ ...productForm, active: event.target.checked })}
                      type="checkbox"
                    />
                    Producto activo
                  </label>
                  <input
                    value={String(productForm.sort_order)}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => setProductForm({ ...productForm, sort_order: Number(event.target.value) })}
                    type="number"
                    placeholder="Orden"
                  />
                </div>

                <div className="modal-form">
                  <div className="field-grid">
                    <input value={productForm.name} onChange={(event: ChangeEvent<HTMLInputElement>) => setProductForm({ ...productForm, name: event.target.value })} placeholder="Nombre" />
                    <input value={productForm.brand} onChange={(event: ChangeEvent<HTMLInputElement>) => setProductForm({ ...productForm, brand: event.target.value })} placeholder="Marca" />
                    <select value={productForm.category_id ?? ''} onChange={(event: ChangeEvent<HTMLSelectElement>) => setProductForm({ ...productForm, category_id: event.target.value || null })}>
                      <option value="">Sin categoría</option>
                      {data.categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={productForm.description ?? ''}
                      onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setProductForm({ ...productForm, description: event.target.value })}
                      placeholder="Descripción"
                    />
                  </div>

                  <div className="variant-editor">
                    <h4>Variantes</h4>
                    {(productForm.product_variants ?? []).map((variant: ProductVariant, index: number) => (
                      <div key={variant.id || index} className="variant-item">
                        <input
                          value={variant.title ?? ''}
                          onChange={(event: ChangeEvent<HTMLInputElement>) => {
                            const next = [...(productForm.product_variants ?? [])];
                            next[index] = { ...variant, title: event.target.value };
                            setProductForm({ ...productForm, product_variants: next });
                          }}
                          placeholder="Título"
                        />
                        <input
                          value={String(variant.price)}
                          onChange={(event: ChangeEvent<HTMLInputElement>) => {
                            const next = [...(productForm.product_variants ?? [])];
                            next[index] = { ...variant, price: Number(event.target.value) };
                            setProductForm({ ...productForm, product_variants: next });
                          }}
                          type="number"
                          placeholder="Precio"
                        />
                        <textarea
                          value={JSON.stringify(variant.details ?? {}, null, 2)}
                          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
                            const next = [...(productForm.product_variants ?? [])];
                            try {
                              next[index] = { ...variant, details: JSON.parse(event.target.value) };
                            } catch {
                              next[index] = { ...variant, details: variant.details };
                            }
                            setProductForm({ ...productForm, product_variants: next });
                          }}
                          placeholder="Detalles JSON"
                        />
                      </div>
                    ))}
                    <button
                      className="secondary"
                      type="button"
                      onClick={() =>
                        setProductForm({
                          ...productForm,
                          product_variants: [...(productForm.product_variants ?? []), { id: '', product_id: productForm.id, title: '', price: 0, details: {}, sort_order: 1 }]
                        })
                      }
                    >
                      Agregar variante
                    </button>
                  </div>

                  <div className="modal-actions">
                    <button type="button" className="primary" onClick={() => void saveProduct()}>
                      Guardar
                    </button>
                    {selectedProduct?.active ? (
                      <button type="button" className="secondary" onClick={() => void deactivateProduct(selectedProduct.id)}>
                        Desactivar
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
