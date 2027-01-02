import assert from "node:assert/strict";
import { AccountService, MembershipApiError, type MembershipTransport } from "../membership/account-service";
import { deviceIdentity, encode, keyHash } from "../membership/crypto";
import { PRO_CAPABILITIES, type LeaseClaims, type LocalAccountState, type MembershipStorage, type MembershipProduct, type MembershipSaleOffer, type MembershipEarlyOffer } from "../membership/types";
import { getProPluginAccess } from "../membership/access";
import { setMembershipLanguageProbe } from "../membership/messages";
import { betaBundle, pricingProducts } from "./account-membership-pricing";
import type { AccountStatistics } from "../settings/account-membership-model";

/** In-memory server and real ES256 leases; no network, mail, model or Vault. */
export async function runMembershipAccountServiceTests(): Promise<void> {
  try {
    for (const [language, expected] of [
      ["zh-CN", "邮箱或密码不正确。请检查后重试；如忘记密码，请在 EchoInk 官网重设。"],
      ["en", "The email or password is incorrect. Check and try again, or reset your password on the EchoInk website."],
    ]) {
      setMembershipLanguageProbe(() => language);
      const error = new MembershipApiError("AUTH_FAILED");
      assert.equal(error.code, "AUTH_FAILED", "display copy must not change the protocol code");
      assert.equal(error.message, expected, "login failure points to website password recovery in both languages");
      assert.doesNotMatch(error.message, /验证码登录|sign in with an email code/i);
    }
  } finally {
    setMembershipLanguageProbe(() => undefined);
  }
  const signer = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const keys = [{ kid: "fixture", alg: "ES256", publicKey: await crypto.subtle.exportKey("jwk", signer.publicKey) }];
  const identity = await deviceIdentity();
  const encoder = new TextEncoder();
  const account = (id = "A") => ({ id, email: `${id}@example.test`, name: id, joinedAt: "2026-10-08", avatar: null, passwordSet: true });
  const start = Date.parse("2026-10-08T00:00:00Z");
  async function fixture(options: { lifetime?: boolean; active?: boolean; bound?: boolean; anonymous?: boolean } = {}) {
    let earlyAvailable = false; let offerStatus = "available";
    let salesOpen = false; let maxSalesOpen: boolean | undefined; const opened: string[] = [];
    let proMonthlyPoints: number | undefined;
    let wall = start, state = options.lifetime ? "lifetime" : options.active ? "active" : "free", offline = false, limit = false, invalidLease = false;
    let identityError: Error | null = null;
    let productsError: Error | null = null, rightsError: Error | null = null;
    let catalog: MembershipProduct[] | null = null;
    let offers: MembershipSaleOffer[] | undefined;
    let earlyOffer: MembershipEarlyOffer | null | undefined;
    let saved: LocalAccountState = options.anonymous ? {} : { token: "A", account: account() };
    const activeDevices = new Set(options.bound ? ["A"] : []);
    const calls: string[] = [];
    const storage: MembershipStorage = { persistent: true, read: async () => structuredClone(saved), write: async value => { saved = structuredClone(value); }, identity: async () => { if (identityError) throw identityError; return identity; } };
    const expiresAt = start + 2000;
    async function lease(id = "A") {
      const claims: LeaseClaims = { schema: 1, iss: "echoink", sub: id, deviceId: `device-${id}`, keyHash: await keyHash(identity.publicKey), capabilities: [...PRO_CAPABILITIES], major: 2, iat: start, exp: expiresAt };
      const data = `${encode(encoder.encode(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "fixture" })))}.${encode(encoder.encode(JSON.stringify(claims)))}`;
      const signature = encode(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer.privateKey, encoder.encode(data))));
      return `${data}.${signature}`;
    }
    let waitRights: (() => Promise<void>) | null = null;
    let waitLease: (() => Promise<void>) | null = null;
    let waitProducts: (() => Promise<void>) | null = null;
    const transport: MembershipTransport = async (path, _method, body: any, token) => {
      calls.push(path);
      if (offline) throw new Error("OFFLINE");
      if (path === "/api/notices") return { notices: [{ id: "gift", kind: "gift", title: "Gift", points: 100, desc: "", grantsOnClaim: true }] };
      if (path === "/api/auth/logout") return {};
      if (path === "/api/auth/login" || path === "/api/auth/password") return { token: body.email.startsWith("B") ? "B" : "A" };
      if (path === "/api/account") return account(token);
      if (path === "/api/products") {
        const response = { products: catalog ?? [
          ...(earlyAvailable ? [{ id: "early", prices: { CNY: 2990, USD: 999 }, days: null, available: true, availability: "available", currencies: ["CNY"] }] : []),
          { id: "month", prices: { CNY: 900, USD: 299 }, days: 30, available: true, availability: "available", currencies: ["CNY"] },
          { id: "quarter", prices: { CNY: 1900, USD: 699 }, days: 90, available: true, availability: "available", currencies: ["CNY"] },
          { id: "year", prices: { CNY: 4900, USD: 1999 }, days: 365, available: true, availability: "available", currencies: ["CNY"] },
        ], salesOpen, maxSalesOpen, proMonthlyPoints, ...(offers && { offers }), earlyOffer, betaOffer: { status: offerStatus, visible: offerStatus !== "stopped" } };
        const error = productsError;
        if (waitProducts) await waitProducts();
        if (error) throw error;
        return response;
      }
      if (path === "/api/membership") {
        if (waitRights) await waitRights();
        if (rightsError) throw rightsError;
        const devices = activeDevices.has(token!) ? [{ id: `device-${token}`, name: "test", platform: "fixture", verified: wall }] : [];
        while (limit && devices.length < 3) devices.push({ id: `other-${devices.length}`, name: "other", platform: "fixture", verified: wall });
        return { state, ...(options.lifetime && { planId: "early", planName: betaBundle.name, planNameEn: betaBundle.nameEn }),
          serverTime: wall, expiresAt: state === "active" ? expiresAt : null, deviceLimit: 3, devices, capabilities: [...PRO_CAPABILITIES] };
      }
      if (path === "/api/redeem") { state = "active"; return {}; }
      if (path === "/api/devices/challenge") return { challengeId: "challenge", nonce: "nonce" };
      if (path === "/api/devices/activate" || path === "/api/devices/lease") {
        assert.ok(body.signature, "activation and renewal use device proof");
        if (path === "/api/devices/activate") {
          if (!activeDevices.has(token!) && limit) throw new MembershipApiError("DEVICE_LIMIT");
          activeDevices.add(token!);
        } else if (!activeDevices.has(token!)) throw new MembershipApiError("DEVICE_REVOKED");
        const response = { lease: invalidLease ? "invalid" : await lease(token), deviceId: `device-${token}`, serverTime: wall };
        if (path === "/api/devices/lease" && waitLease) await waitLease();
        return response;
      }
      if (path === `/api/devices/device-${token}` && _method === "DELETE") { activeDevices.delete(token!); return {}; }
      if (path === "/api/keys") return { keys };
      throw new Error(`unexpected route ${path}`);
    };
    const service = new AccountService(storage, transport, "https://fixture.invalid", url => opened.push(url), "https://fixture.invalid", () => "configured", () => wall);
    await service.initialize();
    return { service, storage, calls, opened, offers(value: MembershipSaleOffer[]) { offers = value; }, maxSales(value: boolean | undefined) { maxSalesOpen = value; }, monthly(value: number | undefined) { proMonthlyPoints = value; }, sales(value: boolean) { salesOpen = value; }, early(value: boolean) { earlyAvailable = value; }, beta(value: string) { offerStatus = value; }, bindings: () => [...activeDevices], offline(value: boolean) { offline = value; }, limit(value: boolean) { limit = value; }, invalid(value: boolean) { invalidLease = value; }, wall(value: number) { wall = value; }, failIdentity(error: Error | null) { identityError = error; }, waitRights(value: (() => Promise<void>) | null) { waitRights = value; }, waitLease(value: (() => Promise<void>) | null) { waitLease = value; }, catalog(value: MembershipProduct[]) { catalog = value; }, offer(value: MembershipEarlyOffer | null | undefined) { earlyOffer = value; }, failProducts(error: Error | null) { productsError = error; }, failRights(error: Error | null) { rightsError = error; }, waitProducts(value: (() => Promise<void>) | null) { waitProducts = value; } };
  }
  const maxShop = await fixture();
  assert.deepEqual(await maxShop.service.getNotices("2.9.5"), {
    notices: [{ id: "gift", kind: "gift", title: "Gift", points: 100, desc: "", grantsOnClaim: true }]
  });
  try {
    maxShop.catalog([...pricingProducts]);
    // Repeated refreshes exercise closed -> open -> closed with independent PRO sales.
    for (const [pro, max] of [[true, false], [false, true], [true, true], [false, false], [true, false]] as const) {
      maxShop.sales(pro); maxShop.maxSales(max); await maxShop.service.refresh(true);
      assert.equal(maxShop.service.read().salesOpen, pro);
      assert.equal(maxShop.service.read().maxSalesOpen, max);
      assert.equal(maxShop.service.read().products?.length, 7, "closed sales retain the catalogue");
      for (const planId of ["month", "max-month", "max-quarter", "max-year"] as const) {
        const before = maxShop.opened.length;
        const purchase = maxShop.service.actions.selectPlan!({ planId, currency: "CNY" });
        if (planId === "month" ? pro : max) {
          await purchase; assert.equal(maxShop.opened.length, before + 1);
          assert.equal(new URL(maxShop.opened.at(-1)!).searchParams.get("plan"), planId);
        } else {
          await assert.rejects(purchase, error => error instanceof MembershipApiError && error.code === "PRODUCT_UNAVAILABLE");
          assert.equal(maxShop.opened.length, before, "blocked actions never open checkout");
        }
      }
    }
    maxShop.maxSales(true);
    const maxProduct = pricingProducts.find(product => product.id === "max-year")!;
    for (const product of [null, { ...maxProduct, prices: { CNY: 0, USD: 5999 } }, { ...maxProduct, available: false }, { ...maxProduct, availability: "paused" as const }]) {
      maxShop.catalog(product ? [product] : []); await maxShop.service.refresh(true);
      await assert.rejects(maxShop.service.actions.selectPlan!({ planId: "max-year", currency: "CNY" }), error => error instanceof MembershipApiError && error.code === "PRODUCT_UNAVAILABLE");
    }
    maxShop.maxSales(undefined); await maxShop.service.refresh(true);
    assert.equal(maxShop.service.read().maxSalesOpen, false, "old server lacks the Max sale flag");
    maxShop.maxSales(true); await maxShop.service.refresh(true);
    maxShop.failProducts(new Error("catalogue unavailable")); await maxShop.service.refresh();
    assert.equal(maxShop.service.read().maxSalesOpen, false);
    assert.equal(maxShop.service.read().salesOpen, false);
    maxShop.failProducts(null); await maxShop.service.refresh(true);
    await maxShop.service.actions.signOut!();
    assert.equal(maxShop.service.read().maxSalesOpen, false, "sign-out clears sale state");
  } finally { maxShop.service.dispose(); }
  const shop = await fixture({ anonymous: true });
  try {
    assert.equal(shop.service.read().salesOpen, false);
    assert.equal(shop.service.read().proMonthlyPoints, 0);
    for (const allowance of [500, 750, 0, undefined, -1, 1.5, Number.NaN]) {
      shop.monthly(allowance); await shop.service.refresh(true);
      assert.equal(shop.service.read().proMonthlyPoints, allowance === 500 || allowance === 750 ? allowance : 0, "public monthly allowance follows the catalogue, including its off state");
    }
    await assert.rejects(shop.service.actions.selectPlan!({ planId: "month", currency: "CNY" }), error => error instanceof MembershipApiError && error.code === "PRODUCT_UNAVAILABLE");
    shop.sales(true); await shop.service.refresh(); assert.equal(shop.service.read().salesOpen, true);
    const before = shop.calls.length;
    await shop.service.actions.selectPlan!({ planId: "quarter", currency: "CNY" });
    const url = new URL(shop.opened[0]); assert.equal(url.pathname, "/plans"); assert.equal(url.searchParams.get("plan"), "quarter");
    assert.equal(url.searchParams.get("currency"), "CNY"); assert.equal(shop.calls.length, before, "opening a plan never creates a payment or grants rights in the plugin");
    await assert.rejects(shop.service.actions.selectPlan!({ planId: "early", currency: "CNY" }), error => error instanceof MembershipApiError && error.code === "PRODUCT_UNAVAILABLE");
    shop.early(true); shop.beta("stopped"); await shop.service.refresh();
    assert.equal(shop.service.read().betaOffer?.visible, false, "anonymous products response carries stopped beta state");
    const beforeEarly = shop.calls.length;
    await shop.service.actions.selectPlan!({ planId: "early", currency: "CNY" });
    const earlyUrl = new URL(shop.opened.at(-1)!);
    assert.equal(earlyUrl.pathname, "/checkout"); assert.equal(earlyUrl.searchParams.get("plan"), "early");
    assert.equal(shop.calls.length, beforeEarly, "early entry only opens the system browser");
    shop.sales(false); await shop.service.refresh(); assert.equal(shop.service.read().salesOpen, false);
    const beforeOrders = shop.calls.length;
    await shop.service.actions.openPasswordSettings!();
    const passwordUrl = new URL(shop.opened.at(-1)!);
    assert.equal(passwordUrl.pathname + passwordUrl.search, "/account?tab=security&action=password&entry=plugin.account.password");
    await shop.service.actions.openOrders!();
    const orders = new URL(shop.opened.at(-1)!);
    assert.equal(orders.pathname, "/account");
    assert.equal(orders.searchParams.get("tab"), "orders");
    assert.equal(orders.searchParams.get("entry"), "plugin.account.orders");
    assert.deepEqual([...orders.searchParams.keys()].sort(), ["entry", "tab"]);
    assert.equal(shop.calls.length, beforeOrders, "orders can open before sales and login without contacting a payment API");
  } finally { shop.service.dispose(); }

  const owner = await fixture({ lifetime: true, bound: true });
  try {
    const { membership } = owner.service.read();
    assert.equal(membership.state, "lifetime");
    assert.equal(membership.planName, betaBundle.name);
    assert.equal(membership.planNameEn, betaBundle.nameEn);
  } finally { owner.service.dispose(); }

  const sale = await fixture({ anonymous: true });
  try {
    const other = { ...betaBundle, id: "second", slot: 2 };
    sale.sales(true); sale.early(true); sale.offers([betaBundle, other]);
    await sale.service.refresh(true);
    const buy = (offer?: MembershipSaleOffer) => sale.service.actions.selectPlan!({ planId: "early", currency: "CNY", offer });
    await buy(other); await buy(betaBundle);
    assert.deepEqual(sale.opened, [other, betaBundle].map(item => `https://fixture.invalid/checkout?offer=${item.id}&currency=CNY&entry=plugin.plan.offer`));
    const changed = { ...other, prices: { CNY: 8800, USD: null } };
    sale.offers([betaBundle, changed]); await sale.service.refresh(true);
    await assert.rejects(buy(other), { code: "PRODUCT_UNAVAILABLE" });
    await buy(changed);
    sale.offers([]); await sale.service.refresh(true);
    await assert.rejects(buy(changed), { code: "PRODUCT_UNAVAILABLE" });
    await assert.rejects(buy(), { code: "PRODUCT_UNAVAILABLE" });
    sale.offers([other]); await sale.service.refresh(true);
    sale.failProducts(new Error("offline")); await sale.service.refresh();
    await assert.rejects(buy(other), { code: "PRODUCT_UNAVAILABLE" });
    assert.equal(sale.opened.length, 3);
  } finally { sale.service.dispose(); }

  const offer: MembershipEarlyOffer = { enabled: true, limit: 100, sold: 12, remaining: 88, major: null, endsAt: "2026-12-31" };
  const catalog = await fixture({ anonymous: true });
  try {
    catalog.sales(true); catalog.early(true); catalog.offer(offer);
    await catalog.service.refresh(true);
    assert.deepEqual(catalog.service.read().earlyOffer, offer, "the server's full early offer reaches every account view");
    const products = catalog.service.read().products!;
    for (const product of products) {
      catalog.catalog([product]);
      await catalog.service.refresh(true);
      await catalog.service.actions.selectPlan!({ planId: product.id, currency: "USD" });
      assert.equal(new URL(catalog.opened.at(-1)!).searchParams.get("currency"), product.id === "early" ? null : "CNY", "subscription entries force CNY; early checkout has its existing currency-free URL");
      const invalidRows: MembershipProduct[] = [
        ...[0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1].map(CNY => ({ ...product, prices: { ...product.prices, CNY } })),
        { ...product, prices: { USD: 999 } as MembershipProduct["prices"] },
        { ...product, available: false }, { ...product, available: undefined },
        { ...product, availability: "paused" }, { ...product, availability: "sold_out" },
        { ...product, availability: "owned" }, { ...product, availability: undefined },
        { ...product, currencies: ["USD"] }, { ...product, currencies: [] },
      ];
      for (const invalid of invalidRows) {
        catalog.catalog([invalid]); await catalog.service.refresh(true);
        const openedBefore = catalog.opened.length;
        await assert.rejects(catalog.service.actions.selectPlan!({ planId: product.id, currency: "CNY" }), error => error instanceof MembershipApiError && error.code === "PRODUCT_UNAVAILABLE");
        assert.equal(catalog.opened.length, openedBefore, `${product.id} cannot open with an invalid price or unavailable product`);
      }
      catalog.catalog([{ ...product, currencies: undefined }]); await catalog.service.refresh(true);
      await catalog.service.actions.selectPlan!({ planId: product.id, currency: "CNY" });
      catalog.catalog([]); await catalog.service.refresh(true);
      await assert.rejects(catalog.service.actions.selectPlan!({ planId: product.id, currency: "CNY" }), error => error instanceof MembershipApiError && error.code === "PRODUCT_UNAVAILABLE");
    }
    catalog.catalog([...products]); catalog.monthly(500); catalog.offer({ ...offer, endsAt: "2000-01-01" }); await catalog.service.refresh(true);
    assert.equal(catalog.service.read().proMonthlyPoints, 500);
    await catalog.service.actions.selectPlan!({ planId: "early", currency: "CNY" });
    assert.equal(catalog.service.read().earlyOffer?.endsAt, "2000-01-01", "an elapsed display date never closes sales");
    catalog.failProducts(new Error("CATALOG_OFFLINE")); await catalog.service.refresh(true);
    assert.deepEqual(catalog.service.read().products, []);
    assert.equal(catalog.service.read().salesOpen, false);
    assert.equal(catalog.service.read().proMonthlyPoints, 0, "failed catalogue refresh clears the old monthly promise");
    assert.equal(catalog.service.read().earlyOffer, null);
    assert.equal(catalog.service.read().verificationError, "暂时无法读取套餐信息。请检查网络后重试。", "raw catalogue errors never reach the account page");
    assert.equal(catalog.service.read().membership.state, "anonymous");
    await assert.rejects(catalog.service.actions.selectPlan!({ planId: "month", currency: "CNY" }), error => error instanceof MembershipApiError && error.code === "PRODUCT_UNAVAILABLE");
    catalog.failProducts(null); catalog.offer({ ...offer, endsAt: "2027-01-31" }); await catalog.service.refresh(true);
    assert.equal(catalog.service.read().earlyOffer?.endsAt, "2027-01-31", "retry uses the current server date");
    assert.equal(catalog.service.read().verificationError, null);
    catalog.offer(undefined); await catalog.service.refresh(true);
    assert.equal(catalog.service.read().earlyOffer, null, "an older server without earlyOffer clears the previous date");
  } finally { catalog.service.dispose(); }

  const catalogFailure = await fixture({ active: true, bound: true });
  try {
    catalogFailure.sales(true); catalogFailure.early(true); catalogFailure.offer(offer); catalogFailure.offers([betaBundle]);
    await catalogFailure.service.refresh(true);
    const before = await catalogFailure.storage.read();
    const leaseRequests = catalogFailure.calls.filter(path => path === "/api/devices/lease").length;
    catalogFailure.failProducts(new Error("CATALOG_OFFLINE")); catalogFailure.wall(start + 100);
    let finishRights!: () => void;
    const rightsPending = new Promise<void>(resolve => { finishRights = resolve; });
    catalogFailure.waitRights(() => rightsPending);
    let stopWaiting!: () => void;
    const cleared = new Promise<void>(resolve => {
      stopWaiting = catalogFailure.service.subscribe(() => {
        if (catalogFailure.service.read().products?.length === 0 && catalogFailure.service.read().salesOpen === false) resolve();
      });
    });
    const verifying = catalogFailure.service.actions.verify!();
    await cleared;
    assert.equal(catalogFailure.service.read().offers, undefined);
    assert.equal(catalogFailure.service.read().earlyOffer, null, "a failed catalogue is cleared before a pending rights refresh finishes");
    await assert.rejects(catalogFailure.service.actions.selectPlan!({ planId: "early", currency: "CNY" }), error => error instanceof MembershipApiError && error.code === "PRODUCT_UNAVAILABLE");
    finishRights(); stopWaiting(); catalogFailure.waitRights(null); await verifying;
    const refreshed = await catalogFailure.storage.read();
    assert.equal(refreshed.rights?.serverTime, start + 100, "a failed catalogue still refreshes account rights");
    assert.equal(catalogFailure.calls.filter(path => path === "/api/devices/lease").length, leaseRequests + 1, "a failed catalogue still renews the signed device lease");
    assert.equal(catalogFailure.service.read().membership.state, "active");
    assert.equal(catalogFailure.service.checkCapability("finance.export"), true);
    assert.deepEqual(catalogFailure.service.read().products, []);
    assert.equal(catalogFailure.service.read().salesOpen, false);
    assert.equal(catalogFailure.service.read().earlyOffer, null);
    assert.ok(refreshed.lease && before.lease);
    const beforeOffline = await catalogFailure.storage.read();
    catalogFailure.offline(true); await assert.rejects(catalogFailure.service.actions.verify!(), /OFFLINE/);
    const afterOffline = await catalogFailure.storage.read();
    assert.deepEqual(afterOffline, beforeOffline, "catalogue and network failure never rewrite the cached rights or signed lease");
    assert.equal(catalogFailure.service.checkCapability("finance.export"), true);
    assert.equal(catalogFailure.service.read().membership.state, "offline-valid");
  } finally { catalogFailure.service.dispose(); }

  const expiredSession = await fixture({ active: true, bound: true });
  try {
    expiredSession.sales(true); expiredSession.early(true); expiredSession.offer(offer); await expiredSession.service.refresh(true);
    expiredSession.failRights(new MembershipApiError("AUTH_REQUIRED"));
    await assert.rejects(expiredSession.service.actions.verify!(), /重新登录/);
    assert.deepEqual(await expiredSession.storage.read(), {}, "session rejection persists the cleared account");
    assert.equal(expiredSession.service.read().membership.state, "anonymous");
    assert.deepEqual(expiredSession.service.read().products, []);
    assert.equal(expiredSession.service.read().earlyOffer, null);
    assert.equal(expiredSession.service.read().salesOpen, false);
    assert.equal(expiredSession.service.checkCapability("finance.export"), false);
  } finally { expiredSession.service.dispose(); }

  for (const fail of [false, true]) {
    const lateProducts = await fixture({ anonymous: true });
    try {
      lateProducts.sales(true); lateProducts.early(true); lateProducts.offer(offer); await lateProducts.service.refresh(true);
      let entered!: () => void, finish!: () => void;
      const requested = new Promise<void>(resolve => { entered = resolve; });
      const held = new Promise<void>(resolve => { finish = resolve; });
      lateProducts.waitProducts(() => { entered(); return held; });
      if (fail) lateProducts.failProducts(new Error("STALE_CATALOG_FAILURE"));
      const stale = lateProducts.service.refresh(true);
      await requested;
      await lateProducts.service.actions.signOut!();
      assert.equal(lateProducts.service.read().earlyOffer, null);
      assert.deepEqual(lateProducts.service.read().products, []);
      finish(); await stale;
      assert.equal(lateProducts.service.read().salesOpen, false, "a late anonymous catalogue cannot reopen purchases after sign-out");
      assert.equal(lateProducts.service.read().earlyOffer, null);
      assert.deepEqual(lateProducts.service.read().products, []);
      assert.equal(lateProducts.service.read().verificationError, null, "a stale catalogue failure cannot change the new session error");
    } finally { lateProducts.service.dispose(); }
  }
  const localUsage = await fixture({ anonymous: true });
  const usageListeners = new Set<() => void>();
  const replacementListeners = new Set<() => void>();
  let statistics: AccountStatistics = { ...localUsage.service.read().statistics,
    totalTokens: 1200, totalTurns: 2, coverage: "2026-10-08 起记录 · Token 估算",
    days: [{ date: "2026-10-08", tokens: 1200, turns: 2, input: 1000, output: 200 }] };
  let usageUpdates = 0;
  const stopUsageUpdates = localUsage.service.subscribe(() => { usageUpdates++; });
  try {
    localUsage.service.setStatisticsSource({ read: () => statistics,
      subscribe: listener => { usageListeners.add(listener); return () => { usageListeners.delete(listener); }; } });
    assert.equal(localUsage.service.read().identity, null);
    assert.equal(localUsage.service.checkCapability("finance.export"), false);
    assert.deepEqual(localUsage.service.read().statistics, statistics, "local usage is available without login or PRO");
    const beforeUpdate = usageUpdates;
    statistics = { ...statistics, totalTokens: 1320 };
    usageListeners.forEach(listener => listener());
    assert.equal(usageUpdates, beforeUpdate + 1, "usage changes notify the existing account subscription");
    assert.equal(localUsage.service.read().statistics.totalTokens, 1320);
    await localUsage.service.actions.signOut!();
    assert.equal(localUsage.service.read().statistics.totalTokens, 1320, "sign-out does not reset vault usage");
    localUsage.service.setStatisticsSource({ read: () => statistics,
      subscribe: listener => { replacementListeners.add(listener); return () => { replacementListeners.delete(listener); }; } });
    assert.equal(usageListeners.size, 0, "replacing the source releases its previous subscription");
    assert.equal(replacementListeners.size, 1);
  } finally {
    localUsage.service.dispose();
    stopUsageUpdates();
  }
  assert.equal(replacementListeners.size, 0, "account disposal releases the usage subscription");

  const f = await fixture();
  try {
    assert.equal(f.service.read().membership.state, "free");
    assert.equal(getProPluginAccess(f.service, false).canToggle, false);
    await f.service.actions.redeem!("synthetic-code");
    assert.ok(f.calls.includes("/api/devices/activate"), "redemption activates this device automatically");
    assert.equal(f.service.read().membership.state, "active");
    assert.equal(f.service.checkCapability("finance.export"), true);
    f.offline(true);
    await assert.rejects(f.service.actions.verify!(), /OFFLINE/);
    assert.equal(f.service.read().membership.state, "offline-valid");
    assert.equal(f.service.checkCapability("finance.export"), true, "strict failure preserves valid signed offline rights");
    await f.service.refresh(); // Background refresh catches the same failure.
    const restarted = new AccountService(f.storage, async () => { throw new Error("OFFLINE"); }, "https://fixture.invalid", () => {}, "https://fixture.invalid", () => "configured", () => start);
    try { await restarted.initialize(); assert.equal(restarted.read().membership.state, "offline-valid"); assert.equal(getProPluginAccess(restarted, true).canWrite, true); }
    finally { restarted.dispose(); }
    f.wall(start + 2001);
    assert.equal(f.service.read().membership.state, "expired", "known subscription expiry presents Free, not an unknown verification state");
    assert.equal(getProPluginAccess(f.service, true).canEnter, true);
    assert.equal(getProPluginAccess(f.service, true).canWrite, false);
    await f.service.actions.signOut!();
    assert.equal(f.service.read().membership.state, "anonymous");
    assert.equal(f.service.checkCapability("finance.export"), false);
  } finally { f.service.dispose(); }

  const full = await fixture();
  try {
    full.limit(true);
    await assert.rejects(full.service.actions.redeem!("synthetic-code"), /设备名额已满/);
    assert.equal(full.service.checkCapability("finance.export"), false, "redeem POST alone does not grant PRO");
    full.limit(false); full.invalid(true);
    await assert.rejects(full.service.actions.activateDevice!("test"), /LEASE_INVALID/);
    assert.equal(full.service.checkCapability("finance.export"), false, "invalid signature grants no product permission");
    full.invalid(false);
    await full.service.actions.activateDevice!("test");
    assert.equal(full.service.checkCapability("finance.export"), true, "device-management recovery obtains signed PRO");
  } finally { full.service.dispose(); }

  const relogin = await fixture();
  try {
    await relogin.service.actions.redeem!("synthetic-code");
    const activations = relogin.calls.filter(path => path === "/api/devices/activate").length;
    relogin.limit(true);
    await relogin.service.actions.signIn!({ email: "A@example.test", method: "password", credential: "synthetic-only" });
    assert.equal(relogin.service.read().membership.state, "active", "same-account login restores an existing device even when all seats are occupied");
    assert.equal(relogin.service.read().membership.devices?.find(device => device.current)?.id, "device-A");
    assert.equal(relogin.calls.filter(path => path === "/api/devices/activate").length, activations, "restoring a device never activates a new seat");
    assert.deepEqual(relogin.bindings(), ["A"]);
  } finally { relogin.service.dispose(); }

  const anotherVault = await fixture({ active: true, bound: true, anonymous: true });
  try {
    await anotherVault.service.actions.signIn!({ email: "A@example.test", method: "password", credential: "synthetic-only" });
    assert.equal(anotherVault.service.read().membership.state, "active", "a fresh local session recovers the server binding using the shared persistent device key");
    assert.equal(anotherVault.service.checkCapability("finance.export"), true);
    assert.ok(anotherVault.calls.includes("/api/devices/lease"));
    assert.ok(!anotherVault.calls.includes("/api/devices/activate"));
  } finally { anotherVault.service.dispose(); }

  const unbound = await fixture({ active: true, anonymous: true });
  try {
    await unbound.service.actions.signIn!({ email: "A@example.test", method: "password", credential: "synthetic-only" });
    assert.equal(unbound.service.read().membership.state, "device-required", "first login leaves an unbound device awaiting explicit activation");
    assert.equal(unbound.service.read().verificationError, null, "an unbound device is not a connection or verification failure");
    assert.equal(unbound.service.checkCapability("finance.export"), false);
    unbound.limit(true);
    await unbound.service.actions.verify!();
    assert.equal(unbound.service.read().membership.state, "device-limit", "a new device still respects the account's occupied seats");
    assert.equal(unbound.service.read().verificationError, null);
    assert.deepEqual(unbound.bindings(), []);
    assert.ok(!unbound.calls.includes("/api/devices/activate"));
  } finally { unbound.service.dispose(); }

  const removed = await fixture({ active: true, bound: true });
  try {
    assert.equal(removed.service.read().membership.state, "active");
    await removed.service.actions.removeDevice!("device-A");
    assert.deepEqual(removed.service.read().membership.devices, [], "device count refreshes before removal resolves");
    await removed.service.actions.removeDevice!("device-A");
    assert.equal(removed.service.read().verificationError, null, "repeated removal does not create a false account error");
    await removed.service.actions.verify!();
    await removed.service.actions.signIn!({ email: "A@example.test", method: "password", credential: "synthetic-only" });
    assert.equal(removed.service.read().membership.state, "device-required", "refresh and relogin do not recreate a deliberately removed binding");
    assert.equal(removed.service.read().verificationError, null);
    assert.equal(removed.service.checkCapability("finance.export"), false);
    assert.deepEqual(removed.bindings(), []);
    assert.ok(!removed.calls.includes("/api/devices/activate"));
  } finally { removed.service.dispose(); }

  const unreadable = await fixture({ active: true, bound: true, anonymous: true });
  try {
    unreadable.failIdentity(new Error("synthetic device storage unavailable"));
    await unreadable.service.actions.signIn!({ email: "A@example.test", method: "password", credential: "synthetic-only" });
    assert.equal(unreadable.service.read().membership.state, "verification-required", "identity failure must not be treated as a new, unbound device");
    assert.equal(unreadable.service.read().verificationError, "会员状态未能验证。请检查网络后重试。", "raw storage errors never reach the account page");
    assert.equal(unreadable.service.checkCapability("finance.export"), false);
    await assert.rejects(unreadable.service.actions.activateDevice!("test"), /synthetic device storage unavailable/);
    assert.ok(!unreadable.calls.includes("/api/devices/challenge"));
    assert.ok(!unreadable.calls.includes("/api/devices/activate"));
    assert.deepEqual(unreadable.bindings(), ["A"]);
  } finally { unreadable.service.dispose(); }

  const passwordRotation = await fixture({ active: true, bound: true });
  try {
    const observed: { email: string | null; authorized: boolean }[] = [];
    const unsubscribe = passwordRotation.service.subscribe(() => observed.push({
      email: passwordRotation.service.read().identity?.email ?? null,
      authorized: passwordRotation.service.checkCapability("finance.export")
    }));
    await passwordRotation.service.actions.resetPassword!({ email: "A@example.test", code: "123456", next: "synthetic-password-only" });
    assert.ok(observed.length > 0);
    assert.ok(observed.every(value => value.email === "A@example.test"), "same-account password rotation never emits a fake sign-out that would destroy profile drafts");
    assert.ok(observed.some(value => !value.authorized), "identity continuity does not retain stale authorization");
    observed.length = 0;
    await passwordRotation.service.actions.resetPassword!({ email: "B@example.test", code: "123456", next: "synthetic-password-only" });
    assert.ok(observed.some(value => value.email === null), "a different-account reset clears the previous identity immediately");
    assert.ok(observed.every(value => value.email !== "A@example.test"));
    assert.equal(passwordRotation.service.read().identity?.email, "B@example.test");
    unsubscribe();
  } finally { passwordRotation.service.dispose(); }

  const switched = await fixture();
  try {
    await switched.service.actions.redeem!("synthetic-code");
    let finish!: () => void;
    const held = new Promise<void>(resolve => { finish = resolve; });
    switched.waitRights(() => held);
    const stale = switched.service.refresh(true);
    const login = switched.service.actions.signIn!({ email: "B@example.test", method: "password", credential: "synthetic-only" });
    assert.equal(switched.service.checkCapability("finance.export"), false, "account switch removes A rights immediately");
    switched.waitRights(null); finish();
    await Promise.all([stale, login]);
    assert.equal(switched.service.read().identity?.email, "B@example.test");
    assert.equal(switched.service.checkCapability("finance.export"), false, "late A refresh cannot restore A lease to B");
  } finally { switched.service.dispose(); }

  const lateLease = await fixture({ active: true, bound: true });
  try {
    let entered!: () => void, finish!: () => void;
    const requested = new Promise<void>(resolve => { entered = resolve; });
    const held = new Promise<void>(resolve => { finish = resolve; });
    lateLease.waitLease(() => { entered(); return held; });
    const stale = lateLease.service.refresh(true);
    await requested;
    const login = lateLease.service.actions.signIn!({ email: "B@example.test", method: "password", credential: "synthetic-only" });
    assert.equal(lateLease.service.checkCapability("finance.export"), false);
    lateLease.waitLease(null);
    finish();
    await Promise.all([stale, login]);
    assert.equal(lateLease.service.read().identity?.email, "B@example.test");
    assert.equal(lateLease.service.read().membership.state, "device-required");
    assert.equal(lateLease.service.checkCapability("finance.export"), false, "an A lease arriving after a switch cannot authorize B");
    assert.deepEqual(lateLease.bindings(), ["A"], "recovering B cannot register it automatically");
    assert.ok(!lateLease.calls.includes("/api/devices/activate"));
  } finally { lateLease.service.dispose(); }
  console.log("PASS membership signed account service: four-plan CNY purchase validation, server offer refresh/failure cleanup, rights/lease renewal during catalogue failure, invalid sessions and late catalogue responses, local usage, activation, offline restart/expiry, device recovery, identity failures and late account/lease responses");
}
