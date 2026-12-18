import { randomUUID } from "node:crypto";
import { errorFromResponse, isObject, parseJson, PrimePayError } from "./errors.js";

// Note the ".js" in the import above even though the file is errors.ts: in ES modules the
// import names the file that will exist at runtime. TypeScript maps it back to errors.ts.

/**
 * A JSON object from PrimePay, with fields we have not described yet.
 *
 * `Record<string, unknown>` is roughly `Dictionary<string, object>`. As you port methods,
 * replace it with real interfaces (copy the shapes from your C# models), for example
 * `interface Payment { reference: string; amount: number; status: string }`.
 */
export type PrimePayObject = Record<string, unknown>;

/**
 * Options for `new Client(...)`.
 *
 * An `interface` describes the shape of a plain object. There is no constructor overloading
 * in TypeScript, so SDKs usually take one options object instead, like a C# options class
 * with object-initializer syntax: `new Client({ baseUrl, secretKey })`.
 */
export interface ClientOptions {
  /** The PrimePay API base URL, without the version (no "/v1"). */
  baseUrl: string;
  /** Your PrimePay secret key. Server-side only: never ship it to a browser or mobile app. */
  secretKey: string;
  /** The API version to call. Defaults to "v1". */
  apiVersion?: string;
  /** How long to wait for each request, in milliseconds. Defaults to 30000 (30 seconds). */
  timeoutMs?: number;
  /**
   * The `fetch` function to use. Defaults to Node's built-in `fetch`.
   * Tests pass a fake here, the way you would inject a mock `HttpMessageHandler` in C#.
   */
  fetch?: typeof fetch;
}

/**
 * A transfer to a PrimePay wallet, for `transferToWallet`.
 *
 * POST methods take one request object like this (a C# request class), so callers name
 * each value: `transferToWallet({ amount: 5000, currency: "MWK", phone, idempotencyKey })`.
 */
export interface WalletTransferRequest {
  /** The amount to send, in major units (e.g. 5000 for MWK 5,000). Must be more than 0. */
  amount: number;
  /** Three-letter currency code, such as "MWK". */
  currency: string;
  /** The wallet's phone number, such as "+265...". Check it first with `getWallet`. */
  phone: string;
  /** Optional note shown with the transfer. */
  description?: string;
  /** Required. Reuse the same key when retrying so the money moves only once. */
  idempotencyKey: string;
}

/**
 * A transfer to a PrimePay merchant account, for `transferToMerchantAccount`.
 */
export interface MerchantAccountTransferRequest {
  /** The amount to send, in major units (e.g. 5000 for MWK 5,000). Must be more than 0. */
  amount: number;
  /** Three-letter currency code, such as "MWK". */
  currency: string;
  /** The receiving merchant account's code. Check it first with `getMerchantAccount`. */
  accountCode: string;
  /**
   * "own_account" to move money to another account you own, "other_account" to pay someone
   * else. A union of string literals is TypeScript's lightweight stand-in for a C# enum.
   */
  recipientType: "own_account" | "other_account";
  /** Optional note shown with the transfer. */
  description?: string;
  /** Required. Reuse the same key when retrying so the money moves only once. */
  idempotencyKey: string;
}

/**
 * A payout to a mobile money number, for `payMobileMoney`.
 */
export interface MobileMoneyPayoutRequest {
  /** The amount to send, in major units (e.g. 5000 for MWK 5,000). Must be more than 0. */
  amount: number;
  /** Three-letter currency code, such as "MWK". */
  currency: string;
  /** Operator short code, such as "airtel" or "tnm" (see `listOperators`). */
  provider: string;
  /** The recipient's phone number. Check it first with `getMobileMoneyPhone`. */
  phone: string;
  /** Your own reference for this payout, such as an invoice or order ID. */
  reference: string;
  /** Optional name of the person being paid. */
  recipientName?: string;
  /** Optional note shown with the payout. */
  description?: string;
  /** Required. Reuse the same key when retrying so the money moves only once. */
  idempotencyKey: string;
}

/**
 * A payout to a bank account, for `payBankAccount`.
 */
export interface BankPayoutRequest {
  /** The amount to send, in major units (e.g. 5000 for MWK 5,000). Must be more than 0. */
  amount: number;
  /** Three-letter currency code, such as "MWK". */
  currency: string;
  /** The recipient's bank code (see `getBanks`). */
  bankCode: string;
  /** The recipient's account number. Check it first with `getBank`. */
  accountNumber: string;
  /** The name on the bank account. */
  accountName: string;
  /** Your own reference for this payout, such as an invoice or order ID. */
  reference: string;
  /** Optional name of the person being paid. */
  recipientName?: string;
  /** Optional note shown with the payout. */
  description?: string;
  /** Required. Reuse the same key when retrying so the money moves only once. */
  idempotencyKey: string;
}

/**
 * A new payment link, for `createPaymentLink`.
 */
export interface PaymentLinkRequest {
  /** What the link is for, shown to the customer, such as "Concert ticket". */
  name: string;
  /** The amount to charge, in major units (e.g. 5000 for MWK 5,000). Must be more than 0. */
  amount: number;
  /** Optional extra detail shown to the customer. */
  description?: string;
  /** Ask the customer for their email address. Defaults to false. */
  collectEmail?: boolean;
  /**
   * Optional. Creating a link moves no money, so a random key is used if you leave it out.
   * Pass your own to make retries safe (a retry then returns the same link, not a second one).
   */
  idempotencyKey?: string;
}

/** The customer paying a checkout session. Every field is optional. */
export interface CheckoutCustomer {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
}

/** One line on a checkout session, such as "2 × Goat". */
export interface CheckoutLineItem {
  /** What is being bought, shown to the customer. */
  name: string;
  /** Optional extra detail shown to the customer. */
  description?: string;
  /** How many. */
  quantity: number;
  /** The price of one, in major units. */
  unitAmount: number;
}

/**
 * A new hosted checkout session, for `createCheckoutSession`.
 *
 * Fields here are camelCase like the rest of the SDK. PrimePay's checkout API wants
 * snake_case (`return_url`, `line_items`, ...), and `createCheckoutSession` renames them for
 * you, the way a `[JsonPropertyName("return_url")]` attribute would in C#.
 */
export interface CheckoutSessionRequest {
  /** The total to charge, in major units (e.g. 5000 for MWK 5,000). Must be more than 0. */
  amount: number;
  /** Three-letter currency code, such as "MWK". */
  currency: string;
  /** Your own reference for this checkout, such as an order ID. */
  reference: string;
  /** Shown to the customer on the checkout page. */
  description: string;
  /** Where PrimePay sends the customer after they pay. */
  returnUrl: string;
  /** Where PrimePay sends the customer if they cancel. */
  cancelUrl: string;
  /** Optional customer details, to fill in the checkout page for them. */
  customer?: CheckoutCustomer;
  /** Optional breakdown of what is being bought. */
  lineItems?: CheckoutLineItem[];
  /** Optional string key/value pairs stored with the session (a `Dictionary<string, string>`). */
  metadata?: Record<string, string>;
  /** Optional: take the payment on behalf of this sub-merchant. */
  subMerchantAccountCode?: string;
  /** Required. Reuse the same key when retrying so only one session is created. */
  idempotencyKey: string;
}

/**
 * A mobile money charge, for `createPayment` and `createSubMerchantPayment`.
 */
export interface PaymentRequest {
  /** The amount to charge, in major units (e.g. 5000 for MWK 5,000). Must be more than 0. */
  amount: number;
  /** Three-letter currency code, such as "MWK". */
  currency: string;
  /** The customer's phone number. They approve the charge on that phone. */
  customerPhone: string;
  /** Operator short code, such as "airtel" or "tnm" (see `listOperators`). */
  provider: string;
  /** Your own order ID. Look the payment up by it later with `getPaymentByOrderId`. */
  merchantOrderId: string;
  /** Optional description of the payment. */
  description?: string;
  /** Optional customer email. */
  email?: string;
  /** Optional customer first name. */
  firstName?: string;
  /** Optional customer last name. */
  lastName?: string;
  /** Optional URL PrimePay notifies when the payment's status changes. */
  callbackUrl?: string;
  /** Optional string key/value pairs stored with the payment. */
  metadata?: Record<string, string>;
  /** Required. Reuse the same key when retrying so the customer is charged only once. */
  idempotencyKey: string;
}

/**
 * A new payment link for a sub-merchant, for `createSubMerchantPaymentLink`.
 *
 * `extends` works like inheriting from a base class in C#: this has every field of
 * `PaymentLinkRequest` (name, amount, description, collectEmail) plus the ones below.
 * `Omit<..., "idempotencyKey">` takes that one field out first, so it can be redeclared as
 * required here.
 */
export interface SubMerchantPaymentLinkRequest extends Omit<PaymentLinkRequest, "idempotencyKey"> {
  /** "once" for a link that can be paid only once, "many" for one that can be reused. */
  usage?: "once" | "many";
  /** Optional lifetime of the link, in PrimePay's format. */
  expiresIn?: string;
  /** Optional breakdown of what is being bought (the same shape as checkout line items). */
  items?: CheckoutLineItem[];
  /** Required. Reuse the same key when retrying so only one link is created. */
  idempotencyKey: string;
}

/**
 * A refund, for `refundPayment`.
 */
export interface RefundRequest {
  /**
   * The amount to refund, in major units. Leave it out to refund everything that is left:
   * the SDK then looks up the refundable amount first.
   */
  amount?: number;
  /** Optional reason for the refund. */
  reason?: string;
  /** Required. Reuse the same key when retrying so the money is refunded only once. */
  idempotencyKey: string;
}

/** Options for a GET request. Internal, so not exported. */
interface GetOptions {
  /** Query string values. `undefined` values are left out. */
  query?: Record<string, string | undefined>;
  /** `false` for endpoints with no version in the path, such as the operators list. */
  versioned?: boolean;
}

/**
 * Client for the PrimePay payments API.
 *
 * Every method returns a Promise (the JavaScript `Task<T>`): use `await`, as in C#.
 * Each resolves to the `data` part of PrimePay's JSON response.
 *
 * Errors:
 * - `TypeError` for missing or invalid arguments, thrown before anything is sent.
 * - `PrimePayError` when PrimePay rejects a request or sends a response that is not JSON.
 * - Network problems and timeouts reject with fetch's own errors (for a timeout, an error
 *   whose `name` is "TimeoutError").
 *
 * @example
 * const client = new Client({ baseUrl: "https://api.primepay.example", secretKey: process.env.PRIMEPAY_SECRET_KEY! });
 * const operators = await client.listOperators("MW");
 */
export class Client {
  // `readonly` fields assigned in the constructor, like C# readonly fields.
  readonly baseUrl: string;
  readonly apiVersion: string;
  readonly timeoutMs: number;
  // `#name` is a truly private field: unlike TypeScript's `private`, it cannot be read at
  // runtime from outside (so the key does not show up in console.log(client)).
  readonly #secretKey: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: ClientOptions) {
    // Destructuring with defaults, like optional parameters `string apiVersion = "v1"` in C#.
    const { baseUrl, secretKey, apiVersion = "v1", timeoutMs = 30_000 } = options;

    requireText("baseUrl", baseUrl);
    requireText("secretKey", secretKey);
    requireText("apiVersion", apiVersion);
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new TypeError("timeoutMs must be a positive number of milliseconds.");
    }

    this.baseUrl = baseUrl.trim().replace(/\/+$/, "");
    this.apiVersion = apiVersion.trim().replace(/^\/+|\/+$/g, "");
    this.timeoutMs = timeoutMs;
    this.#secretKey = secretKey;
    // `??` is the same null-coalescing operator as in C#.
    // The arrow function calls the global fetch at request time, with the right `this`.
    this.fetchFn = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  // ---------------------------------------------------------------------------------------
  // Public API. Port the remaining methods from TODO.md here, following these two examples.
  // ---------------------------------------------------------------------------------------

  /**
   * Lists the mobile money operators available in a country.
   *
   * @param country Two-letter ISO country code, such as "MW". Case and spaces are ignored.
   * @returns The operators. Use an operator's `shortCode` as `provider` in other methods.
   * @throws TypeError if `country` is missing or not two letters. PrimePay answers an unknown
   *   country with an empty list rather than an error, so the SDK checks it before sending.
   */
  async listOperators(country: string): Promise<PrimePayObject[]> {
    requireText("country", country);
    const code = country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) {
      throw new TypeError("country must be a two-letter ISO code, for example 'MW'.");
    }
    // This one endpoint has no version in its path.
    return this.get<PrimePayObject[]>("mobile-money/operators", { query: { country: code }, versioned: false });
  }

  /**
   * Looks up a payment by its PrimePay reference.
   *
   * @param reference The payment reference, such as "TXN-...".
   * @returns The payment.
   */
  async getPayment(reference: string): Promise<PrimePayObject> {
    requireText("reference", reference);
    // encodeURIComponent is Uri.EscapeDataString: a "/" in the reference cannot change the path.
    return this.get<PrimePayObject>(`payments/${encodeURIComponent(reference)}`);
  }

  /**
   * Looks up a payment by your own order ID.
   *
   * @param orderId The `merchantOrderId` you gave when creating the payment.
   * @returns The payment.
   */
  async getPaymentByOrderId(orderId: string): Promise<PrimePayObject> {
    requireText("orderId", orderId);
    // The query key is PrimePay's name (merchantOrderId); the value is our parameter.
    return this.get<PrimePayObject>("payments/", { query: { merchantOrderId: orderId } });
  }

  /**
   * Checks a mobile money number before you send a payout to it.
   *
   * @param provider Operator short code, such as "airtel" or "tnm" (see `listOperators`).
   * @param phone The recipient's phone number. Surrounding spaces are removed.
   * @returns The recipient's details, as PrimePay holds them.
   */
  async getMobileMoneyPhone(provider: string, phone: string): Promise<PrimePayObject>{
    requireText("provider", provider);

    requireText("phone", phone);

    return this.get<PrimePayObject>("payouts/mobile-money/recipient", { query: { provider: provider, phone: phone.trim() } });
  }

  /**
   * Lists the banks you can send payouts to.
   *
   * @returns The list of banks. Use a bank's code with `getBank` and `payBankAccount`.
   * @throws PrimePayError if PrimePay's data is neither a list nor an object holding one in
   *   `banks`.
   */
  async getBanks(): Promise<PrimePayObject[]>{
    // `unknown` because PrimePay may send the list itself or `{ banks: [...] }`; check which.
    const data = await this.get<unknown>("payouts/banks");
    // Array.isArray is the runtime check for a list, like `data is IList` in C#.
    if (Array.isArray(data)) return data as PrimePayObject[];
    if (isObject(data) && Array.isArray(data["banks"])) return data["banks"] as PrimePayObject[];
    throw new PrimePayError("PrimePay's banks response holds no list of banks.", { body: data });
  }

  /**
   * Checks a bank account before you send a payout to it.
   *
   * @param bankCode The recipient's bank code (see `getBanks`).
   * @param accountNumber The recipient's account number at that bank.
   * @returns The recipient's details, as PrimePay holds them.
   */
  async getBank(bankCode: string, accountNumber: string): Promise<PrimePayObject>{
    requireText("bankCode", bankCode);

    requireText("accountNumber", accountNumber);

    return this.get<PrimePayObject>("payouts/bank/recipient", {query: {bankCode : bankCode, accountNumber : accountNumber}});
  }

  /**
   * Looks up a payout, for example to check whether it has completed.
   *
   * @param reference The payout reference, such as "PO-...".
   * @returns The payout.
   */
  async getPayout(reference: string): Promise<PrimePayObject>{
    requireText("reference", reference);

    return this.get<PrimePayObject>(`payouts/${encodeURIComponent(reference)}`)
  }

  /**
   * Lists the refunds on a payment and how much can still be refunded.
   *
   * @param reference The payment reference (not a refund reference), such as "TXN-...".
   * @returns An object with `refundable` (the amount left to refund) and `refunds`.
   */
  async getRefunds(reference: string): Promise<PrimePayObject>{
    requireText("reference", reference);
    return this.get<PrimePayObject>(`payments/${encodeURIComponent(reference)}/refunds`)
  }

  /**
   * Looks up one refund.
   *
   * @param reference The refund reference, such as "RFD-...".
   * @returns The refund.
   */
  async getRefund(reference: string): Promise<PrimePayObject>{
    requireText("reference", reference);
    return this.get<PrimePayObject>(`refunds/${encodeURIComponent(reference)}`);
  }
  
  /**
   * Looks up a PrimePay merchant account before you transfer money to it.
   *
   * @param accountCode The merchant account code.
   * @returns The account holder's details.
   */
  async getMerchantAccount(accountCode: string): Promise<PrimePayObject>{
    requireText("accountCode", accountCode);

    return this.get<PrimePayObject>("transfers/merchant-account/recipient", {query: { accountCode : accountCode }});
  }

  /**
   * Looks up a PrimePay wallet by phone number before you transfer money to it.
   *
   * @param phone The wallet's phone number, such as "+265...".
   * @returns The wallet holder's details.
   */
  async getWallet(phone: string): Promise<PrimePayObject>{
    requireText("phone", phone);

    return this.get<PrimePayObject>("transfers/wallet/recipient", {query: { phone : phone }});
  }

  /**
   * Looks up a transfer, for example to check whether it has completed.
   *
   * @param reference The transfer reference, such as "TRW-...".
   * @returns The transfer.
   */
  async getTransfer(reference: string): Promise<PrimePayObject>{
    requireText("reference", reference);

    return this.get<PrimePayObject>(`transfers/${encodeURIComponent(reference)}`);
  }

  /**
   * Looks up a payment link (the shareable link customers pay through).
   *
   * @param linkId The payment link's ID, as returned by `createPaymentLink`.
   * @returns The payment link.
   */
  async getPaymentLink(linkId: string): Promise<PrimePayObject>{
    requireText("linkId", linkId);

    return this.get<PrimePayObject>(`payment-links/${encodeURIComponent(linkId)}`);
  }

  /**
   * Looks up a hosted checkout session, for example to see whether the customer has paid.
   *
   * @param sessionId The checkout session's ID, as returned by `createCheckoutSession`.
   * @returns The checkout session.
   */
  async getCheckOutSession(sessionId: string): Promise<PrimePayObject>{
    requireText("sessionId", sessionId);

    return this.get<PrimePayObject>(`checkout/sessions/${encodeURIComponent(sessionId)}`);
  }

  /**
   * Sends money from your PrimePay balance to a PrimePay wallet. 💸 Moves money.
   *
   * Check the wallet first with `getWallet`, and follow the result with `getTransfer`.
   *
   * @param request The transfer. `idempotencyKey` is required: reuse the same key when you
   *   retry, so PrimePay sends the money only once (use your own transfer or order ID).
   * @returns The transfer, with its reference (such as "TRW-...") and status.
   * @throws TypeError if a required value is missing or `amount` is not a positive number.
   */
  async transferToWallet(request: WalletTransferRequest): Promise<PrimePayObject> {
    const { amount, currency, phone, description, idempotencyKey } = request;
    requireAmount(amount);
    requireText("currency", currency);
    requireText("phone", phone);
    requireText("idempotencyKey", idempotencyKey);

    // Optional fields are added only when given, so PrimePay never receives `null`.
    const body: Record<string, unknown> = { amount, currency: currency.trim(), phone: phone.trim() };
    if (description !== undefined) body["description"] = description;

    return this.post<PrimePayObject>("transfers/wallet", body, idempotencyKey);
  }

  /**
   * Sends money from your PrimePay balance to a PrimePay merchant account. 💸 Moves money.
   *
   * Check the account first with `getMerchantAccount`, and follow the result with `getTransfer`.
   *
   * @param request The transfer. `idempotencyKey` is required: reuse the same key when you
   *   retry, so PrimePay sends the money only once (use your own transfer or order ID).
   * @returns The transfer, with its reference and status.
   * @throws TypeError if a required value is missing, `amount` is not a positive number, or
   *   `recipientType` is not "own_account" or "other_account".
   */
  async transferToMerchantAccount(request: MerchantAccountTransferRequest): Promise<PrimePayObject> {
    const { amount, currency, accountCode, recipientType, description, idempotencyKey } = request;
    requireAmount(amount);
    requireText("currency", currency);
    requireText("accountCode", accountCode);
    // The type already limits recipientType, but plain JavaScript callers can pass anything.
    if (recipientType !== "own_account" && recipientType !== "other_account") {
      throw new TypeError("recipientType must be 'own_account' or 'other_account'.");
    }
    requireText("idempotencyKey", idempotencyKey);

    const body: Record<string, unknown> = {
      amount,
      currency: currency.trim(),
      accountCode: accountCode.trim(),
      recipientType,
    };
    if (description !== undefined) body["description"] = description;

    return this.post<PrimePayObject>("transfers/merchant-account", body, idempotencyKey);
  }

  /**
   * Sends a payout to a mobile money number, such as an Airtel Money or TNM Mpamba wallet.
   * 💸 Moves money.
   *
   * Check the number first with `getMobileMoneyPhone`, and follow the result with `getPayout`.
   *
   * @param request The payout. `idempotencyKey` is required: reuse the same key when you
   *   retry, so PrimePay sends the money only once.
   * @returns The payout, with its PrimePay reference (such as "PO-...") and status.
   * @throws TypeError if a required value is missing or `amount` is not a positive number.
   */
  async payMobileMoney(request: MobileMoneyPayoutRequest): Promise<PrimePayObject> {
    const { amount, currency, provider, phone, reference, recipientName, description, idempotencyKey } = request;
    requireAmount(amount);
    requireText("currency", currency);
    requireText("provider", provider);
    requireText("phone", phone);
    requireText("reference", reference);
    requireText("idempotencyKey", idempotencyKey);

    const body: Record<string, unknown> = {
      amount,
      currency: currency.trim(),
      provider: provider.trim(),
      phone: phone.trim(),
      reference: reference.trim(),
    };
    if (recipientName !== undefined) body["recipientName"] = recipientName;
    if (description !== undefined) body["description"] = description;

    return this.post<PrimePayObject>("payouts/mobile-money", body, idempotencyKey);
  }

  /**
   * Sends a payout to a bank account. 💸 Moves money.
   *
   * Find the bank code with `getBanks`, check the account first with `getBank`, and follow
   * the result with `getPayout`.
   *
   * @param request The payout. `idempotencyKey` is required: reuse the same key when you
   *   retry, so PrimePay sends the money only once.
   * @returns The payout, with its PrimePay reference and status.
   * @throws TypeError if a required value is missing or `amount` is not a positive number.
   */
  async payBankAccount(request: BankPayoutRequest): Promise<PrimePayObject> {
    const {
      amount,
      currency,
      bankCode,
      accountNumber,
      accountName,
      reference,
      recipientName,
      description,
      idempotencyKey,
    } = request;
    requireAmount(amount);
    requireText("currency", currency);
    requireText("bankCode", bankCode);
    requireText("accountNumber", accountNumber);
    requireText("accountName", accountName);
    requireText("reference", reference);
    requireText("idempotencyKey", idempotencyKey);

    const body: Record<string, unknown> = {
      amount,
      currency: currency.trim(),
      bankCode: bankCode.trim(),
      accountNumber: accountNumber.trim(),
      accountName: accountName.trim(),
      reference: reference.trim(),
    };
    if (recipientName !== undefined) body["recipientName"] = recipientName;
    if (description !== undefined) body["description"] = description;

    return this.post<PrimePayObject>("payouts/bank", body, idempotencyKey);
  }

  /**
   * Creates a payment link you can share with customers (by SMS, WhatsApp, email...).
   * No money moves until a customer pays through the link.
   *
   * @param request The link. `idempotencyKey` is optional here.
   * @returns The new payment link, with its ID and the URL to share.
   * @throws TypeError if `name` is missing or `amount` is not a positive number.
   */
  async createPaymentLink(request: PaymentLinkRequest): Promise<PrimePayObject> {
    // `collectEmail = false` is a default value while destructuring, like an optional
    // parameter with a default in C# (`bool collectEmail = false`).
    const { name, amount, description, collectEmail = false, idempotencyKey } = request;
    requireText("name", name);
    requireAmount(amount);

    const body: Record<string, unknown> = { name: name.trim(), amount, collectEmail };
    if (description !== undefined) body["description"] = description;

    return this.post<PrimePayObject>("payment-links", body, idempotencyKey);
  }

  /**
   * Creates a payment link on behalf of one of your sub-merchants. 💸 The money goes to the
   * sub-merchant when a customer pays through the link.
   *
   * @param subMerchantCode The sub-merchant's code.
   * @param request The link. Unlike `createPaymentLink`, `idempotencyKey` is required here.
   * @returns The new payment link, with its ID and the URL to share.
   * @throws TypeError if `subMerchantCode`, `name` or `idempotencyKey` is missing, `amount`
   *   is not a positive number, or `usage` is not "once" or "many".
   */
  async createSubMerchantPaymentLink(
    subMerchantCode: string,
    request: SubMerchantPaymentLinkRequest,
  ): Promise<PrimePayObject> {
    const { name, amount, description, collectEmail = false, usage, expiresIn, items, idempotencyKey } = request;
    requireText("subMerchantCode", subMerchantCode);
    requireText("name", name);
    requireAmount(amount);
    // The type already limits usage, but plain JavaScript callers can pass anything.
    if (usage !== undefined && usage !== "once" && usage !== "many") {
      throw new TypeError("usage must be 'once' or 'many'.");
    }
    requireText("idempotencyKey", idempotencyKey);

    const body: Record<string, unknown> = { name: name.trim(), amount, collectEmail };
    if (description !== undefined) body["description"] = description;
    if (usage !== undefined) body["usage"] = usage;
    if (expiresIn !== undefined) body["expiresIn"] = expiresIn;
    if (items !== undefined) {
      // camelCase here (unitAmount), unlike checkout sessions' unit_amount.
      body["items"] = items.map((item) =>
        withoutUndefined({
          name: item.name,
          unitAmount: item.unitAmount,
          quantity: item.quantity,
          description: item.description,
        }),
      );
    }

    return this.post<PrimePayObject>(
      `sub-merchants/${encodeURIComponent(subMerchantCode.trim())}/payment-links`,
      body,
      idempotencyKey,
    );
  }

  /**
   * Stops a payment link from accepting payments. Undo it with `reactivatePaymentLink`.
   *
   * @param linkId The payment link's ID, as returned by `createPaymentLink`.
   * @param idempotencyKey Optional key for safe retries. A random one is used if left out.
   * @returns The updated payment link.
   * @throws TypeError if `linkId` is missing.
   */
  async deactivatePaymentLink(linkId: string, idempotencyKey?: string): Promise<PrimePayObject> {
    requireText("linkId", linkId);
    // No body: the URL alone says what to do.
    return this.post<PrimePayObject>(
      `payment-links/${encodeURIComponent(linkId.trim())}/deactivate`,
      undefined,
      idempotencyKey,
    );
  }

  /**
   * Lets a deactivated payment link accept payments again.
   *
   * @param linkId The payment link's ID, as returned by `createPaymentLink`.
   * @param idempotencyKey Optional key for safe retries. A random one is used if left out.
   * @returns The updated payment link.
   * @throws TypeError if `linkId` is missing.
   */
  async reactivatePaymentLink(linkId: string, idempotencyKey?: string): Promise<PrimePayObject> {
    requireText("linkId", linkId);
    return this.post<PrimePayObject>(
      `payment-links/${encodeURIComponent(linkId.trim())}/reactivate`,
      undefined,
      idempotencyKey,
    );
  }

  /**
   * Creates a hosted checkout session: a PrimePay page where the customer pays.
   * 💸 Money moves once the customer pays.
   *
   * Send the customer to the URL in the result, then check the outcome with
   * `getCheckOutSession` (or your callback). Expire an unpaid one with `cancelCheckoutSession`.
   *
   * @param request The session. `idempotencyKey` is required: reuse the same key when you
   *   retry, so only one session is created (use your own order ID).
   * @returns The checkout session, with its ID and the URL to send the customer to.
   * @throws TypeError if a required value is missing or `amount` is not a positive number.
   */
  async createCheckoutSession(request: CheckoutSessionRequest): Promise<PrimePayObject> {
    const {
      amount,
      currency,
      reference,
      description,
      returnUrl,
      cancelUrl,
      customer,
      lineItems,
      metadata,
      subMerchantAccountCode,
      idempotencyKey,
    } = request;
    requireAmount(amount);
    requireText("currency", currency);
    requireText("reference", reference);
    requireText("description", description);
    requireText("returnUrl", returnUrl);
    requireText("cancelUrl", cancelUrl);
    requireText("idempotencyKey", idempotencyKey);

    // snake_case names: the checkout API is the one part of PrimePay that uses them.
    const body: Record<string, unknown> = {
      amount,
      currency: currency.trim(),
      reference: reference.trim(),
      description,
      return_url: returnUrl.trim(),
      cancel_url: cancelUrl.trim(),
    };
    if (customer !== undefined) {
      body["customer"] = withoutUndefined({
        first_name: customer.firstName,
        last_name: customer.lastName,
        email: customer.email,
        phone: customer.phone,
      });
    }
    if (lineItems !== undefined) {
      // `.map` turns each item into a new one, like LINQ's `.Select(...)`.
      body["line_items"] = lineItems.map((item) =>
        withoutUndefined({
          name: item.name,
          description: item.description,
          quantity: item.quantity,
          unit_amount: item.unitAmount,
        }),
      );
    }
    if (metadata !== undefined) body["metadata"] = metadata;
    if (subMerchantAccountCode !== undefined) body["sub_merchant_account_code"] = subMerchantAccountCode;

    return this.post<PrimePayObject>("checkout/sessions", body, idempotencyKey);
  }

  /**
   * Expires a checkout session so it can no longer be paid. A session that is already paid
   * stays paid: refund it with `refundPayment` instead.
   *
   * @param sessionId The checkout session's ID, as returned by `createCheckoutSession`.
   * @param idempotencyKey Optional key for safe retries. A random one is used if left out.
   * @returns The expired checkout session.
   * @throws TypeError if `sessionId` is missing.
   */
  async cancelCheckoutSession(sessionId: string, idempotencyKey?: string): Promise<PrimePayObject> {
    requireText("sessionId", sessionId);
    return this.post<PrimePayObject>(
      `checkout/sessions/${encodeURIComponent(sessionId.trim())}/expire`,
      undefined,
      idempotencyKey,
    );
  }

  /**
   * Charges a customer's mobile money account. 💸 Moves money.
   *
   * The customer gets a prompt on their phone to approve the charge, so the payment usually
   * starts as pending. Check its status later with `getPayment` or `getPaymentByOrderId`,
   * or wait for PrimePay to call your `callbackUrl`.
   *
   * @param request The charge. `idempotencyKey` is required: reuse the same key when you
   *   retry, so the customer is charged only once (use your own order ID).
   * @returns The payment, with its PrimePay reference (such as "TXN-...") and status.
   * @throws TypeError if a required value is missing or `amount` is not a positive number.
   */
  async createPayment(request: PaymentRequest): Promise<PrimePayObject> {
    return this.post<PrimePayObject>("payments/mobile-money", paymentBody(request), request.idempotencyKey);
  }

  /**
   * Charges a customer's mobile money account on behalf of one of your sub-merchants.
   * 💸 Moves money.
   *
   * Works like `createPayment`; the money goes to the sub-merchant.
   *
   * @param subMerchantCode The sub-merchant's code.
   * @param request The charge, the same as for `createPayment`.
   * @returns The payment, with its PrimePay reference and status.
   * @throws TypeError if `subMerchantCode` or another required value is missing, or `amount`
   *   is not a positive number.
   */
  async createSubMerchantPayment(subMerchantCode: string, request: PaymentRequest): Promise<PrimePayObject> {
    requireText("subMerchantCode", subMerchantCode);
    const body = paymentBody(request);
    return this.post<PrimePayObject>(
      `sub-merchants/${encodeURIComponent(subMerchantCode.trim())}/payments/mobile-money`,
      body,
      request.idempotencyKey,
    );
  }

  /**
   * Refunds all or part of a payment. 💸 Moves money.
   *
   * With no `amount` this is a full refund: PrimePay needs an amount, so the SDK first calls
   * `getRefunds` to find what is left. That makes it the one method that may send two requests.
   *
   * @param reference The payment reference, such as "TXN-...".
   * @param request The refund. `idempotencyKey` is required: reuse the same key when you
   *   retry, so the money is refunded only once.
   * @returns The refund. Follow it with `getRefund`, or list them all with `getRefunds`.
   * @throws TypeError if `reference` or `idempotencyKey` is missing, or a given `amount` is
   *   not a positive number.
   * @throws Error if there is nothing left to refund (full refund only).
   * @throws PrimePayError if PrimePay rejects the refund, or the refunds lookup has no
   *   numeric `refundable`.
   */
  async refundPayment(reference: string, request: RefundRequest): Promise<PrimePayObject> {
    const { reason, idempotencyKey } = request;
    // `let`, not `const`: the amount may be filled in below.
    let { amount } = request;
    requireText("reference", reference);
    requireText("idempotencyKey", idempotencyKey);
    if (amount !== undefined) requireAmount(amount);

    const ref = reference.trim();

    // No amount means a full refund, so look up what is left.
    if (amount === undefined) {
      const refunds = await this.getRefunds(ref);
      const refundable = refunds["refundable"];
      if (typeof refundable !== "number") {
        throw new PrimePayError("PrimePay's refunds response has no numeric 'refundable'.", { body: refunds });
      }
      if (refundable <= 0) {
        throw new Error(`Payment ${ref} has nothing left to refund.`);
      }
      amount = refundable;
    }

    const body: Record<string, unknown> = { amount };
    if (reason !== undefined) body["reason"] = reason;

    return this.post<PrimePayObject>(`payments/${encodeURIComponent(ref)}/refunds`, body, idempotencyKey);
  }


  // ---------------------------------------------------------------------------------------
  // Private helpers. Every public method goes through `get` or `post`.
  // `private` works like in C#, but is checked only by the compiler; see #secretKey above for
  // the runtime-private kind.
  // ---------------------------------------------------------------------------------------

  /** Builds `${baseUrl}/${apiVersion}/${path}`, or `${baseUrl}/${path}` for unversioned paths. */
  private url(path: string, versioned: boolean, query?: Record<string, string | undefined>): string {
    const url = versioned ? `${this.baseUrl}/${this.apiVersion}/${path}` : `${this.baseUrl}/${path}`;
    if (!query) return url;

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.append(key, value);
    }
    const text = params.toString();
    return text ? `${url}?${text}` : url;
  }

  // `<T>` is a generic type parameter, exactly like `Task<T> GetAsync<T>(...)` in C#.
  // Note: TypeScript generics are erased at runtime, so `T` is a promise to the compiler,
  // not a checked cast. The JSON is not validated against T.
  private async get<T>(path: string, options: GetOptions = {}): Promise<T> {
    const { query, versioned = true } = options;
    return this.send<T>(this.url(path, versioned, query), {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${this.#secretKey}`,
      },
    });
  }

  /**
   * Sends a POST. Every POST carries an Idempotency-Key so PrimePay carries it out only once.
   * Money-moving methods should REQUIRE the caller's key (see TODO.md); others may fall back
   * to a random one.
   */
  private async post<T>(path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${this.#secretKey}`,
      "Secret-key": this.#secretKey,
      "Idempotency-Key": idempotencyKey || randomUUID(),
    };
    const init: RequestInit = { method: "POST", headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    return this.send<T>(this.url(path, true), init);
  }

  private async send<T>(url: string, init: RequestInit): Promise<T> {
    // AbortSignal.timeout cancels the request after timeoutMs, like HttpClient.Timeout.
    const response = await this.fetchFn(url, { ...init, signal: AbortSignal.timeout(this.timeoutMs) });
    const text = await response.text();
    // `?? undefined` turns the header API's `null` into `undefined`, which we use for "no value".
    const requestId = response.headers.get("x-request-id") ?? undefined;

    if (!response.ok) {
      throw errorFromResponse(response.status, requestId, text);
    }

    const body = parseJson(text);
    if (body === undefined) {
      throw new PrimePayError("PrimePay returned a response that is not JSON.", {
        statusCode: response.status,
        requestId,
        body: text,
      });
    }

    // PrimePay wraps results as { "data": ... }; return just the data.
    if (isObject(body) && "data" in body) {
      return body["data"] as T;
    }
    return body as T;
  }
}

/**
 * Throws a TypeError if `value` is missing, not a string, or blank.
 * TypeScript already rejects missing arguments at compile time, but plain JavaScript callers
 * (and values from `process.env`) can still pass `undefined`, so we check at runtime too.
 */
function requireText(name: string, value: unknown): asserts value is string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${name} is required.`);
  }
}

/** Throws a TypeError unless `value` is a finite number greater than 0. */
function requireAmount(value: unknown): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new TypeError("amount must be a number greater than 0.");
  }
}

/**
 * Returns a copy of `value` without the keys whose value is `undefined`, so optional fields
 * the caller left out are not sent at all.
 */
function withoutUndefined(value: Record<string, unknown>): Record<string, unknown> {
  // Object.entries/fromEntries turn an object into [key, value] pairs and back, a bit like
  // dict.Where(...).ToDictionary(...) in C#.
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
}

/**
 * Checks a `PaymentRequest` and builds the JSON body shared by `createPayment` and
 * `createSubMerchantPayment`. A plain function outside the class, like a private static
 * helper in C#.
 */
function paymentBody(request: PaymentRequest): Record<string, unknown> {
  const { amount, currency, customerPhone, provider, merchantOrderId, idempotencyKey } = request;
  requireAmount(amount);
  requireText("currency", currency);
  requireText("customerPhone", customerPhone);
  requireText("provider", provider);
  requireText("merchantOrderId", merchantOrderId);
  requireText("idempotencyKey", idempotencyKey);

  return withoutUndefined({
    amount,
    currency: currency.trim(),
    customerPhone: customerPhone.trim(),
    provider: provider.trim(),
    merchantOrderId: merchantOrderId.trim(),
    description: request.description,
    email: request.email,
    firstName: request.firstName,
    lastName: request.lastName,
    callbackUrl: request.callbackUrl,
    metadata: request.metadata,
  });
}
