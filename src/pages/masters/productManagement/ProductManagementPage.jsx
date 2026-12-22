import { useCallback, useEffect, useState } from 'react'
import ProductManagement from './ProductManagement'
import { productApi, taxonomyApi, warehouseApi } from './productApi'

// Loads everything the Product Management page needs and turns its create / update /
// delete callbacks into API calls. The page itself only works with plain objects.
const ok = (data, message) => ({ success: true, data, message })
const fail = (error) => ({ success: false, message: error?.message || 'Request failed' })

// A new category from the product form is filed under this department, because the
// form only asks for a name. Pick the "Other"/"Miscellaneous" department when present.
const defaultDepartment = (departments = []) =>
  departments.find((d) => /other|misc/i.test(d.name)) || departments[0] || null

export default function ProductManagementPage() {
  const [products, setProducts] = useState([])
  const [taxonomy, setTaxonomy] = useState({ brands: [], categories: [], subCategories: [], departments: [] })
  const [warehouses, setWarehouses] = useState([])
  const [loadingData, setLoadingData] = useState(true)

  const loadProducts = useCallback(async () => {
    const all = []
    let page = 1
    let hasNext = false
    do {
      const res = await productApi.listAll({ page })
      all.push(...(res?.data?.products || []))
      hasNext = res?.data?.pagination?.hasNext === true
      page += 1
    } while (hasNext)
    setProducts(all)
  }, [])

  const loadTaxonomy = useCallback(async () => {
    try { setTaxonomy(await taxonomyApi.load()) } catch { /* keep the last lists */ }
  }, [])

  const fetchAll = useCallback(async () => {
    setLoadingData(true)
    try {
      await Promise.all([
        loadProducts().catch(() => {}),
        loadTaxonomy(),
        // Warehouses need Warehouse Master access; without it Opening Stock is simply hidden.
        warehouseApi.list().then(setWarehouses).catch(() => setWarehouses([])),
      ])
    } finally {
      setLoadingData(false)
    }
  }, [loadProducts, loadTaxonomy])

  useEffect(() => { fetchAll() }, [fetchAll])

  const addProduct = async (payload) => {
    try {
      const res = await productApi.save(null, payload)
      if (res.success) await loadProducts()
      return res
    } catch (error) { return fail(error) }
  }

  const updateProduct = async (id, payload, current) => {
    try {
      const res = await productApi.save(id, payload, current)
      if (res.success) await loadProducts()
      return res
    } catch (error) { return fail(error) }
  }

  const addCategory = async ({ name }) => {
    try {
      const parent = defaultDepartment(taxonomy.departments)
      const res = await taxonomyApi.createNode({ name, ...(parent ? { parent: parent._id } : {}) })
      await loadTaxonomy()
      return ok(res?.data, res?.message)
    } catch (error) { return fail(error) }
  }

  const addSubCategory = async ({ name, category_id: categoryId }) => {
    try {
      const res = await taxonomyApi.createNode({ name, parent: categoryId })
      await loadTaxonomy()
      return ok(res?.data, res?.message)
    } catch (error) { return fail(error) }
  }

  const addBrand = async ({ name }) => {
    try {
      const res = await taxonomyApi.createBrand({ name })
      await loadTaxonomy()
      return ok(res?.data, res?.message)
    } catch (error) { return fail(error) }
  }

  const removeNode = async (id) => {
    try {
      const res = await taxonomyApi.deleteNode(id)
      if (res?.success === false) return fail(res)
      await loadTaxonomy()
      return ok(null, res?.message)
    } catch (error) { return fail(error) }
  }

  const deleteBrand = async (id) => {
    try {
      const res = await taxonomyApi.deleteBrand(id)
      if (res?.success === false) return fail(res)
      await loadTaxonomy()
      return ok(null, res?.message)
    } catch (error) { return fail(error) }
  }

  return (
    <ProductManagement
      products={products}
      categories={taxonomy.categories}
      subCategories={taxonomy.subCategories}
      brands={taxonomy.brands}
      warehouses={warehouses}
      loadingData={loadingData}
      addProduct={addProduct}
      updateProduct={updateProduct}
      addCategory={addCategory}
      addBrand={addBrand}
      addSubCategory={addSubCategory}
      deleteCategory={removeNode}
      deleteBrand={deleteBrand}
      deleteSubCategory={removeNode}
      fetchAll={fetchAll}
      mode="admin"
    />
  )
}
