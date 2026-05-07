export const NORWOOD_STAGES: Record<number, { img: string; label: string }> = {
  1: { img: "/norwood/stage-1.svg", label: "Stage 1" },
  2: { img: "/norwood/stage-2.svg", label: "Stage 2" },
  3: { img: "/norwood/stage-3.svg", label: "Stage 3" },
  4: { img: "/norwood/stage-4.svg", label: "Stage 4" },
  5: { img: "/norwood/stage-5.svg", label: "Stage 5" },
};

export const CATALOG_DATA = {
  products: [
    {
      id: 1,
      title: "Minoxidil 5%",
      vendor: "Radiance360",
      image: "https://images.pexels.com/photos/3807517/pexels-photo-3807517.jpeg",
      variants: [
        { id: 101, product_id: 1, title: "1 Piece - Prepaid", price: "2500", compare_at_price: "3000", option1: "1 Piece", option2: "Prepaid", option3: "Prepaid", sku: "MIN-5-1P", inventory_quantity: 100, inventory_policy: "continue", requires_shipping: true, taxable: true, weight: 100, weight_unit: "g", inventory_item_id: 1, admin_graphql_api_id: "gid://shopify/Variant/1", position: 1 },
        { id: 102, product_id: 1, title: "1 Piece - COD", price: "2700", compare_at_price: "3200", option1: "1 Piece", option2: "COD", option3: "COD", sku: "MIN-5-1P-COD", inventory_quantity: 100, inventory_policy: "continue", requires_shipping: true, taxable: true, weight: 100, weight_unit: "g", inventory_item_id: 2, admin_graphql_api_id: "gid://shopify/Variant/2", position: 2 },
      ],
    },
    {
      id: 2,
      title: "Anti-DHT Shampoo",
      vendor: "Radiance360",
      image: "https://images.pexels.com/photos/3962307/pexels-photo-3962307.jpeg",
      variants: [
        { id: 201, product_id: 2, title: "Prepaid", price: "1500", compare_at_price: "2000", option1: "Prepaid", option2: "Prepaid", option3: null, sku: "SHAMPOO-DHT-P", inventory_quantity: 150, inventory_policy: "continue", requires_shipping: true, taxable: true, weight: 250, weight_unit: "g", inventory_item_id: 3, admin_graphql_api_id: "gid://shopify/Variant/3", position: 1 },
        { id: 202, product_id: 2, title: "COD", price: "1700", compare_at_price: "2200", option1: "COD", option2: "COD", option3: null, sku: "SHAMPOO-DHT-COD", inventory_quantity: 150, inventory_policy: "continue", requires_shipping: true, taxable: true, weight: 250, weight_unit: "g", inventory_item_id: 4, admin_graphql_api_id: "gid://shopify/Variant/4", position: 2 },
      ],
    },
  ],
};
