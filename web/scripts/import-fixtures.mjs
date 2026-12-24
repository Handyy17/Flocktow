// One-way conversion of legacyDummy's exact synthetic records to test UUIDs.
// Independent from the new parser: a change in mapping must fail the comparison.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const html = readFileSync(new URL("../../references/index.smart-import.html", import.meta.url), "utf8").replaceAll("\r\n", "\n");
if (createHash("sha256").update(html).digest("hex") !== "4fe2b697685e30502edfa865f980f882346a0a02e8ecdeed82d947c8fddabc8a") {
  throw Error("HTML Smart Import tidak cocok.");
}
const source = JSON.parse(html.match(/const reference=(\{"orderKeys":.*\});/)[1]);
const object = (keys, values) => Object.fromEntries(keys.map((key, i) => [key, values[i]]));
const stores = { Shopee: "80000000-0000-4000-8000-000000000001", TikTok: "80000000-0000-4000-8000-000000000002" };
const orders = source.orders.map(values => {
  const o = object(source.orderKeys, values);
  return { kind: "order", store: stores[o.platform], platform: o.platform, ref: o.remoteId, date: o.date,
    original: o.originalState, completed: o.completed || null, method: o.method, state: o.state, payStatus: o.payStatus,
    shipStatus: o.shipStatus, discount: o.discount, items: o.items.map(({ cost, productId, ...item }) => ({
      ...item, productId: `90000000-0000-4000-8000-${productId.slice(4).padStart(12, "0")}`,
      total: item.qty * item.price, expectedCost: cost, restocked: 0,
    })) };
});
const ledger = source.lines.map(values => {
  const { key, id, ...line } = object(source.lineKeys, values);
  const platform = id.startsWith("SP-") ? "Shopee" : "TikTok";
  return { ...line, store: stores[platform], ref: id.slice(3), platform, event: JSON.parse(key)[4] };
});
const folder = new URL("../../supabase/fixtures/", import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL("import.sql", folder), `-- Generated from the audited legacyDummy examples by web/scripts/import-fixtures.mjs.
-- Synthetic catalog only. No orders or payments are preloaded.
begin;
insert into public.import_examples(business_id,payload)
select '20000000-0000-4000-8000-000000000005',value from jsonb_array_elements($sample$[
${[...orders, ...ledger].map(row => JSON.stringify(row)).join(",\n")}
]$sample$::jsonb);
insert into public.products(business_id,id,sku,name,variant,cost_price,selling_price)
select distinct on (i->>'sku') business_id,(i->>'productId')::uuid,i->>'sku',i->>'name',i->>'variant',
       (i->>'expectedCost')::numeric,(i->>'price')::numeric
  from public.import_examples cross join lateral jsonb_array_elements(payload->'items') i
  where business_id='20000000-0000-4000-8000-000000000005'
  order by i->>'sku',payload->>'ref';
commit;
`, { flag: "wx" });
