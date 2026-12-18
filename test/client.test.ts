import { describe, expect, it } from "vitest";
import { Client, PrimePayError } from "../src/index.js";

// vitest works like xUnit/NUnit: `describe` groups tests (a test class), `it` is one test
// (a [Fact]), and `expect(x).toBe(y)` is Assert.Equal(y, x).

/** One request the fake fetch received. */
interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

/**
 * Builds a client whose `fetch` never touches the network. It records each request in `calls`
 * and answers with the given status, body and headers. In C# you would fake HttpMessageHandler.
 */
function fakeClient(
  response: { status?: number; body?: unknown; text?: string; headers?: Record<string, string> } = {},
  options: { apiVersion?: string; baseUrl?: string } = {},
) {
  const calls: Call[] = [];

  const fakeFetch: typeof fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: { ...(init?.headers as Record<string, string>) },
      body: init?.body as string | undefined,
    });
    const text = response.text ?? JSON.stringify(response.body ?? { data: {} });
    return new Response(text, { status: response.status ?? 200, headers: response.headers });
  };

  const client = new Client({
    baseUrl: options.baseUrl ?? "https://api.primepay.test/",
    secretKey: "sk_test_123",
    apiVersion: options.apiVersion,
    fetch: fakeFetch,
  });
  return { client, calls };
}

/** Runs `action`, expects it to reject with a PrimePayError, and returns the error. */
async function catchPrimePayError(action: () => Promise<unknown>): Promise<PrimePayError> {
  const error = await action().then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(error).toBeInstanceOf(PrimePayError);
  return error as PrimePayError;
}

describe("Client constructor", () => {
  it("trims trailing slashes from the base URL and the version", async () => {
    const { client, calls } = fakeClient({}, { baseUrl: "https://api.primepay.test///", apiVersion: "/v2/" });
    await client.getPayment("TXN-1");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v2/payments/TXN-1");
  });

  it("defaults to v1", () => {
    const { client } = fakeClient();
    expect(client.apiVersion).toBe("v1");
    expect(client.timeoutMs).toBe(30_000);
  });

  it("rejects a missing base URL or secret key", () => {
    expect(() => new Client({ baseUrl: "", secretKey: "sk" })).toThrow(TypeError);
    expect(() => new Client({ baseUrl: "https://x.test", secretKey: "  " })).toThrow(TypeError);
  });

  it("rejects a timeout that is not positive", () => {
    expect(() => new Client({ baseUrl: "https://x.test", secretKey: "sk", timeoutMs: 0 })).toThrow(TypeError);
  });

  it("does not expose the secret key", () => {
    const { client } = fakeClient();
    expect(JSON.stringify(client)).not.toContain("sk_test_123");
  });
});

describe("listOperators", () => {
  it("calls the unversioned operators path with an upper-case country", async () => {
    const { client, calls } = fakeClient({ body: { data: [{ shortCode: "airtel" }] } });

    const operators = await client.listOperators(" mw ");

    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/mobile-money/operators?country=MW");
    expect(operators).toEqual([{ shortCode: "airtel" }]);
  });

  it("sends the secret key as a bearer token, and no idempotency key on GET", async () => {
    const { client, calls } = fakeClient({ body: { data: [] } });
    await client.listOperators("MW");

    expect(calls[0]!.headers["Authorization"]).toBe("Bearer sk_test_123");
    expect(calls[0]!.headers["Secret-key"]).toBeUndefined();
    expect(calls[0]!.headers["Idempotency-Key"]).toBeUndefined();
  });

  // it.each runs the same test for every value, like [Theory] with [InlineData].
  it.each(["", "   ", "M", "MWI", "M1", "12"])("rejects %j before sending", async (country) => {
    const { client, calls } = fakeClient();
    await expect(client.listOperators(country)).rejects.toThrow(TypeError);
    expect(calls).toHaveLength(0);
  });

  it("rejects a missing country from JavaScript callers", async () => {
    const { client, calls } = fakeClient();
    // `as never` silences the compiler so we can simulate a plain-JavaScript caller.
    await expect(client.listOperators(undefined as never)).rejects.toThrow("country is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getPayment", () => {
  it("calls the versioned payments path and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "TXN-1", status: "success" } } });

    const payment = await client.getPayment("TXN-1");

    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payments/TXN-1");
    expect(payment).toEqual({ reference: "TXN-1", status: "success" });
  });

  it("encodes the reference so it cannot change the path", async () => {
    const { client, calls } = fakeClient();
    await client.getPayment("a/b ?c");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payments/a%2Fb%20%3Fc");
  });

  it("returns the whole body when there is no data wrapper", async () => {
    const { client } = fakeClient({ body: { reference: "TXN-1" } });
    expect(await client.getPayment("TXN-1")).toEqual({ reference: "TXN-1" });
  });

  it.each(["", "  "])("rejects the blank reference %j before sending", async (reference) => {
    const { client, calls } = fakeClient();
    await expect(client.getPayment(reference)).rejects.toThrow("reference is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getPaymentByOrderId", () => {
  it("sends the order ID as merchantOrderId on the versioned payments path", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "TXN-1", merchantOrderId: "order-42" } } });

    const payment = await client.getPaymentByOrderId("order-42");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payments/?merchantOrderId=order-42");
    expect(payment).toEqual({ reference: "TXN-1", merchantOrderId: "order-42" });
  });

  it("encodes the order ID in the query string", async () => {
    const { client, calls } = fakeClient();
    await client.getPaymentByOrderId("order 42&x=1");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payments/?merchantOrderId=order+42%26x%3D1");
  });

  it.each(["", "  "])("rejects the blank order ID %j before sending", async (orderId) => {
    const { client, calls } = fakeClient();
    await expect(client.getPaymentByOrderId(orderId)).rejects.toThrow("orderId is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getMobileMoneyPhone", () => {
  it("sends the provider and phone to the mobile money recipient path", async () => {
    const { client, calls } = fakeClient({ body: { data: { name: "Test Recipient" } } });

    const recipient = await client.getMobileMoneyPhone("tnm", "+265990000000");

    expect(calls[0]!.method).toBe("GET");
    // URLSearchParams encodes "+" as %2B; a raw "+" in a query string would mean a space.
    expect(calls[0]!.url).toBe(
      "https://api.primepay.test/v1/payouts/mobile-money/recipient?provider=tnm&phone=%2B265990000000",
    );
    expect(recipient).toEqual({ name: "Test Recipient" });
  });

  it("trims spaces around the phone number", async () => {
    const { client, calls } = fakeClient();
    await client.getMobileMoneyPhone("tnm", " +265990000000 ");
    expect(calls[0]!.url).toContain("phone=%2B265990000000");
    expect(calls[0]!.url).not.toContain("%20");
  });

  it.each([
    ["", "+265990000000", "provider is required."],
    ["tnm", "  ", "phone is required."],
  ])("rejects provider %j and phone %j before sending", async (provider, phone, message) => {
    const { client, calls } = fakeClient();
    await expect(client.getMobileMoneyPhone(provider, phone)).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });
});

describe("getBanks", () => {
  it("calls the banks path and returns a list as PrimePay sends it", async () => {
    const { client, calls } = fakeClient({ body: { data: [{ code: "NBM" }, { code: "STD" }] } });

    const banks = await client.getBanks();

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payouts/banks");
    expect(banks).toEqual([{ code: "NBM" }, { code: "STD" }]);
  });

  it("unpacks the list from { banks: [...] }, as the live API sends it", async () => {
    const { client } = fakeClient({ body: { data: { banks: [{ code: "NBM" }] } } });
    expect(await client.getBanks()).toEqual([{ code: "NBM" }]);
  });

  it.each([{ banks: "none" }, { other: [] }, "text", null])(
    "throws PrimePayError when the data %j holds no list",
    async (data) => {
      const { client } = fakeClient({ body: { data } });
      const error = await catchPrimePayError(() => client.getBanks());
      expect(error.message).toBe("PrimePay's banks response holds no list of banks.");
      expect(error.body).toEqual(data);
    },
  );
});

describe("getBank", () => {
  it("sends the bank code and account number to the bank recipient path", async () => {
    const { client, calls } = fakeClient({ body: { data: { accountName: "Test Account" } } });

    const recipient = await client.getBank("NBM", "1000123456");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(
      "https://api.primepay.test/v1/payouts/bank/recipient?bankCode=NBM&accountNumber=1000123456",
    );
    expect(recipient).toEqual({ accountName: "Test Account" });
  });

  it.each([
    ["", "1000123456", "bankCode is required."],
    ["NBM", "", "accountNumber is required."],
  ])("rejects bank code %j and account number %j before sending", async (bankCode, accountNumber, message) => {
    const { client, calls } = fakeClient();
    await expect(client.getBank(bankCode, accountNumber)).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });
});

describe("getRefunds", () => {
  it("calls the refunds path under the payment and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { refundable: 500, refunds: [{ reference: "RFD-1" }] } } });

    const result = await client.getRefunds("TXN-1");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payments/TXN-1/refunds");
    expect(result).toEqual({ refundable: 500, refunds: [{ reference: "RFD-1" }] });
  });

  it("encodes the payment reference", async () => {
    const { client, calls } = fakeClient();
    await client.getRefunds("a/b");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payments/a%2Fb/refunds");
  });

  it.each(["", "  "])("rejects the blank reference %j before sending", async (reference) => {
    const { client, calls } = fakeClient();
    await expect(client.getRefunds(reference)).rejects.toThrow("reference is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getRefund", () => {
  it("calls the refunds path and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "RFD-1", amount: 500 } } });

    const refund = await client.getRefund("RFD-1");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/refunds/RFD-1");
    expect(refund).toEqual({ reference: "RFD-1", amount: 500 });
  });

  it("encodes the refund reference", async () => {
    const { client, calls } = fakeClient();
    await client.getRefund("a/b");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/refunds/a%2Fb");
  });

  it.each(["", "  "])("rejects the blank reference %j before sending", async (reference) => {
    const { client, calls } = fakeClient();
    await expect(client.getRefund(reference)).rejects.toThrow("reference is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getPayout", () => {
  it("calls the payouts path and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "PO-1", status: "completed" } } });

    const payout = await client.getPayout("PO-1");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payouts/PO-1");
    expect(payout).toEqual({ reference: "PO-1", status: "completed" });
  });

  it("encodes the payout reference", async () => {
    const { client, calls } = fakeClient();
    await client.getPayout("a/b");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payouts/a%2Fb");
  });

  it.each(["", "  "])("rejects the blank reference %j before sending", async (reference) => {
    const { client, calls } = fakeClient();
    await expect(client.getPayout(reference)).rejects.toThrow("reference is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getMerchantAccount", () => {
  it("sends the account code to the merchant account recipient path", async () => {
    const { client, calls } = fakeClient({ body: { data: { accountName: "Test Merchant" } } });

    const account = await client.getMerchantAccount("12345678");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(
      "https://api.primepay.test/v1/transfers/merchant-account/recipient?accountCode=12345678",
    );
    expect(account).toEqual({ accountName: "Test Merchant" });
  });

  it.each(["", "  "])("rejects the blank account code %j before sending", async (accountCode) => {
    const { client, calls } = fakeClient();
    await expect(client.getMerchantAccount(accountCode)).rejects.toThrow("accountCode is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getWallet", () => {
  it("sends the phone to the wallet recipient path", async () => {
    const { client, calls } = fakeClient({ body: { data: { name: "Test Wallet" } } });

    const wallet = await client.getWallet("+265990000000");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/transfers/wallet/recipient?phone=%2B265990000000");
    expect(wallet).toEqual({ name: "Test Wallet" });
  });

  it.each(["", "  "])("rejects the blank phone %j before sending", async (phone) => {
    const { client, calls } = fakeClient();
    await expect(client.getWallet(phone)).rejects.toThrow("phone is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getTransfer", () => {
  it("calls the transfers path and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "TRW-1", status: "completed" } } });

    const transfer = await client.getTransfer("TRW-1");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/transfers/TRW-1");
    expect(transfer).toEqual({ reference: "TRW-1", status: "completed" });
  });

  it("encodes the transfer reference", async () => {
    const { client, calls } = fakeClient();
    await client.getTransfer("a/b");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/transfers/a%2Fb");
  });

  it.each(["", "  "])("rejects the blank reference %j before sending", async (reference) => {
    const { client, calls } = fakeClient();
    await expect(client.getTransfer(reference)).rejects.toThrow("reference is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getPaymentLink", () => {
  it("calls the payment links path and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { id: "link-1", active: true } } });

    const link = await client.getPaymentLink("link-1");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payment-links/link-1");
    expect(link).toEqual({ id: "link-1", active: true });
  });

  it("encodes the link ID", async () => {
    const { client, calls } = fakeClient();
    await client.getPaymentLink("a/b");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payment-links/a%2Fb");
  });

  it.each(["", "  "])("rejects the blank ID %j before sending", async (id) => {
    const { client, calls } = fakeClient();
    await expect(client.getPaymentLink(id)).rejects.toThrow("linkId is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("getCheckOutSession", () => {
  it("calls the checkout sessions path and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { id: "cs-1", status: "open" } } });

    const session = await client.getCheckOutSession("cs-1");

    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/checkout/sessions/cs-1");
    expect(session).toEqual({ id: "cs-1", status: "open" });
  });

  it("encodes the session ID", async () => {
    const { client, calls } = fakeClient();
    await client.getCheckOutSession("a/b");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/checkout/sessions/a%2Fb");
  });

  it.each(["", "  "])("rejects the blank ID %j before sending", async (id) => {
    const { client, calls } = fakeClient();
    await expect(client.getCheckOutSession(id)).rejects.toThrow("sessionId is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("transferToWallet", () => {
  const transfer = { amount: 5000, currency: "MWK", phone: "+265990000000", idempotencyKey: "tr-42" };

  it("posts the transfer with the caller's idempotency key and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "TRW-1", status: "pending" } } });

    const result = await client.transferToWallet({ ...transfer, description: "Rent" });

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/transfers/wallet");
    expect(call.headers["Idempotency-Key"]).toBe("tr-42");
    expect(call.headers["Secret-key"]).toBe("sk_test_123");
    expect(JSON.parse(call.body!)).toEqual({ amount: 5000, currency: "MWK", phone: "+265990000000", description: "Rent" });
    expect(result).toEqual({ reference: "TRW-1", status: "pending" });
  });

  it("leaves out the description when it is not given", async () => {
    const { client, calls } = fakeClient();
    await client.transferToWallet(transfer);
    expect(JSON.parse(calls[0]!.body!)).not.toHaveProperty("description");
  });

  it.each(["currency", "phone", "idempotencyKey"] as const)("rejects a blank %s before sending", async (field) => {
    const { client, calls } = fakeClient();
    await expect(client.transferToWallet({ ...transfer, [field]: " " })).rejects.toThrow(`${field} is required.`);
    expect(calls).toHaveLength(0);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("rejects the amount %s before sending", async (amount) => {
    const { client, calls } = fakeClient();
    await expect(client.transferToWallet({ ...transfer, amount })).rejects.toThrow("amount must be a number greater than 0.");
    expect(calls).toHaveLength(0);
  });
});

describe("transferToMerchantAccount", () => {
  const transfer = {
    amount: 2500,
    currency: "MWK",
    accountCode: "MA-001",
    recipientType: "other_account" as const,
    idempotencyKey: "tm-7",
  };

  it("posts the transfer with the caller's idempotency key and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "TRM-1", status: "pending" } } });

    const result = await client.transferToMerchantAccount({ ...transfer, description: "Invoice 9" });

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/transfers/merchant-account");
    expect(call.headers["Idempotency-Key"]).toBe("tm-7");
    expect(JSON.parse(call.body!)).toEqual({
      amount: 2500,
      currency: "MWK",
      accountCode: "MA-001",
      recipientType: "other_account",
      description: "Invoice 9",
    });
    expect(result).toEqual({ reference: "TRM-1", status: "pending" });
  });

  it("leaves out the description when it is not given", async () => {
    const { client, calls } = fakeClient();
    await client.transferToMerchantAccount({ ...transfer, recipientType: "own_account" });
    const body = JSON.parse(calls[0]!.body!);
    expect(body).not.toHaveProperty("description");
    expect(body.recipientType).toBe("own_account");
  });

  it.each(["currency", "accountCode", "idempotencyKey"] as const)("rejects a blank %s before sending", async (field) => {
    const { client, calls } = fakeClient();
    await expect(client.transferToMerchantAccount({ ...transfer, [field]: " " })).rejects.toThrow(`${field} is required.`);
    expect(calls).toHaveLength(0);
  });

  it("rejects an unknown recipient type from JavaScript callers", async () => {
    const { client, calls } = fakeClient();
    const bad = { ...transfer, recipientType: "someone" } as unknown as typeof transfer;
    await expect(client.transferToMerchantAccount(bad)).rejects.toThrow("recipientType must be 'own_account' or 'other_account'.");
    expect(calls).toHaveLength(0);
  });

  it.each([0, -5, Number.NaN])("rejects the amount %s before sending", async (amount) => {
    const { client, calls } = fakeClient();
    await expect(client.transferToMerchantAccount({ ...transfer, amount })).rejects.toThrow("amount must be a number greater than 0.");
    expect(calls).toHaveLength(0);
  });
});

describe("payMobileMoney", () => {
  const payout = {
    amount: 15000,
    currency: "MWK",
    provider: "airtel",
    phone: " +265990000000 ",
    reference: "INV-100",
    idempotencyKey: "po-1",
  };

  it("posts the payout with the caller's idempotency key and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "PO-1", status: "pending" } } });

    const result = await client.payMobileMoney({ ...payout, recipientName: "Chikondi Banda", description: "Salary" });

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/payouts/mobile-money");
    expect(call.headers["Idempotency-Key"]).toBe("po-1");
    expect(JSON.parse(call.body!)).toEqual({
      amount: 15000,
      currency: "MWK",
      provider: "airtel",
      phone: "+265990000000",
      reference: "INV-100",
      recipientName: "Chikondi Banda",
      description: "Salary",
    });
    expect(result).toEqual({ reference: "PO-1", status: "pending" });
  });

  it("leaves out the optional fields when they are not given", async () => {
    const { client, calls } = fakeClient();
    await client.payMobileMoney(payout);
    const body = JSON.parse(calls[0]!.body!);
    expect(body).not.toHaveProperty("recipientName");
    expect(body).not.toHaveProperty("description");
  });

  it.each(["currency", "provider", "phone", "reference", "idempotencyKey"] as const)(
    "rejects a blank %s before sending",
    async (field) => {
      const { client, calls } = fakeClient();
      await expect(client.payMobileMoney({ ...payout, [field]: " " })).rejects.toThrow(`${field} is required.`);
      expect(calls).toHaveLength(0);
    },
  );

  it.each([0, -100, Number.NaN])("rejects the amount %s before sending", async (amount) => {
    const { client, calls } = fakeClient();
    await expect(client.payMobileMoney({ ...payout, amount })).rejects.toThrow("amount must be a number greater than 0.");
    expect(calls).toHaveLength(0);
  });
});

describe("payBankAccount", () => {
  const payout = {
    amount: 250000,
    currency: "MWK",
    bankCode: " NBM ",
    accountNumber: " 1000123456 ",
    accountName: " Chikondi Banda ",
    reference: "INV-200",
    idempotencyKey: "bank-po-1",
  };

  it("posts the payout with the caller's idempotency key and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "PO-2", status: "pending" } } });

    const result = await client.payBankAccount({ ...payout, recipientName: "Chikondi", description: "Supplier invoice" });

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/payouts/bank");
    expect(call.headers["Idempotency-Key"]).toBe("bank-po-1");
    expect(JSON.parse(call.body!)).toEqual({
      amount: 250000,
      currency: "MWK",
      bankCode: "NBM",
      accountNumber: "1000123456",
      accountName: "Chikondi Banda",
      reference: "INV-200",
      recipientName: "Chikondi",
      description: "Supplier invoice",
    });
    expect(result).toEqual({ reference: "PO-2", status: "pending" });
  });

  it("leaves out the optional fields when they are not given", async () => {
    const { client, calls } = fakeClient();
    await client.payBankAccount(payout);
    const body = JSON.parse(calls[0]!.body!);
    expect(body).not.toHaveProperty("recipientName");
    expect(body).not.toHaveProperty("description");
  });

  it.each(["currency", "bankCode", "accountNumber", "accountName", "reference", "idempotencyKey"] as const)(
    "rejects a blank %s before sending",
    async (field) => {
      const { client, calls } = fakeClient();
      await expect(client.payBankAccount({ ...payout, [field]: " " })).rejects.toThrow(`${field} is required.`);
      expect(calls).toHaveLength(0);
    },
  );

  it.each([0, -100, Number.NaN])("rejects the amount %s before sending", async (amount) => {
    const { client, calls } = fakeClient();
    await expect(client.payBankAccount({ ...payout, amount })).rejects.toThrow("amount must be a number greater than 0.");
    expect(calls).toHaveLength(0);
  });
});

describe("createPaymentLink", () => {
  it("posts the link with the given idempotency key and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { id: "PL-1", url: "https://pay.example/PL-1" } } });

    const result = await client.createPaymentLink({
      name: " Concert ticket ",
      amount: 5000,
      description: "Front row",
      collectEmail: true,
      idempotencyKey: "link-1",
    });

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/payment-links");
    expect(call.headers["Idempotency-Key"]).toBe("link-1");
    expect(JSON.parse(call.body!)).toEqual({
      name: "Concert ticket",
      amount: 5000,
      collectEmail: true,
      description: "Front row",
    });
    expect(result).toEqual({ id: "PL-1", url: "https://pay.example/PL-1" });
  });

  it("defaults collectEmail to false, leaves out description and makes up a key", async () => {
    const { client, calls } = fakeClient();
    await client.createPaymentLink({ name: "Ticket", amount: 5000 });
    const call = calls[0]!;
    expect(JSON.parse(call.body!)).toEqual({ name: "Ticket", amount: 5000, collectEmail: false });
    expect(call.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects a blank name before sending", async () => {
    const { client, calls } = fakeClient();
    await expect(client.createPaymentLink({ name: " ", amount: 5000 })).rejects.toThrow("name is required.");
    expect(calls).toHaveLength(0);
  });

  it.each([0, -100, Number.NaN])("rejects the amount %s before sending", async (amount) => {
    const { client, calls } = fakeClient();
    await expect(client.createPaymentLink({ name: "Ticket", amount })).rejects.toThrow(
      "amount must be a number greater than 0.",
    );
    expect(calls).toHaveLength(0);
  });
});

// `describe.each` runs the same tests for both methods, like an NUnit [TestCase] on a fixture.
describe.each([
  ["deactivatePaymentLink", "deactivate"],
  ["reactivatePaymentLink", "reactivate"],
] as const)("%s", (method, action) => {
  it("posts with no body to the encoded link ID", async () => {
    const { client, calls } = fakeClient({ body: { data: { id: "PL 1", status: action } } });

    const result = await client[method](" PL 1 ", "link-key");

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe(`https://api.primepay.test/v1/payment-links/PL%201/${action}`);
    expect(call.headers["Idempotency-Key"]).toBe("link-key");
    expect(call.body).toBeUndefined();
    expect(result).toEqual({ id: "PL 1", status: action });
  });

  it("makes up an idempotency key when none is given", async () => {
    const { client, calls } = fakeClient();
    await client[method]("PL-1");
    expect(calls[0]!.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects a blank link ID before sending", async () => {
    const { client, calls } = fakeClient();
    await expect(client[method](" ")).rejects.toThrow("linkId is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("createCheckoutSession", () => {
  const session = {
    amount: 10000,
    currency: "MWK",
    reference: " ORDER-1 ",
    description: "Two goats",
    returnUrl: " https://shop.example/thanks ",
    cancelUrl: "https://shop.example/cart",
    idempotencyKey: "checkout-1",
  };

  it("posts a snake_case body with the caller's idempotency key and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { id: "cs_1", url: "https://pay.example/cs_1" } } });

    const result = await client.createCheckoutSession({
      ...session,
      customer: { firstName: "Chikondi", email: "chikondi@example.com" },
      lineItems: [
        { name: "Goat", quantity: 2, unitAmount: 5000 },
        { name: "Delivery", description: "Blantyre", quantity: 1, unitAmount: 0 },
      ],
      metadata: { cart: "42" },
      subMerchantAccountCode: "SUB-1",
    });

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/checkout/sessions");
    expect(call.headers["Idempotency-Key"]).toBe("checkout-1");
    expect(JSON.parse(call.body!)).toEqual({
      amount: 10000,
      currency: "MWK",
      reference: "ORDER-1",
      description: "Two goats",
      return_url: "https://shop.example/thanks",
      cancel_url: "https://shop.example/cart",
      customer: { first_name: "Chikondi", email: "chikondi@example.com" },
      line_items: [
        { name: "Goat", quantity: 2, unit_amount: 5000 },
        { name: "Delivery", description: "Blantyre", quantity: 1, unit_amount: 0 },
      ],
      metadata: { cart: "42" },
      sub_merchant_account_code: "SUB-1",
    });
    expect(result).toEqual({ id: "cs_1", url: "https://pay.example/cs_1" });
  });

  it("leaves out the optional fields when they are not given", async () => {
    const { client, calls } = fakeClient();
    await client.createCheckoutSession(session);
    expect(Object.keys(JSON.parse(calls[0]!.body!)).sort()).toEqual(
      ["amount", "cancel_url", "currency", "description", "reference", "return_url"],
    );
  });

  it.each(["currency", "reference", "description", "returnUrl", "cancelUrl", "idempotencyKey"] as const)(
    "rejects a blank %s before sending",
    async (field) => {
      const { client, calls } = fakeClient();
      await expect(client.createCheckoutSession({ ...session, [field]: " " })).rejects.toThrow(`${field} is required.`);
      expect(calls).toHaveLength(0);
    },
  );

  it.each([0, -100, Number.NaN])("rejects the amount %s before sending", async (amount) => {
    const { client, calls } = fakeClient();
    await expect(client.createCheckoutSession({ ...session, amount })).rejects.toThrow(
      "amount must be a number greater than 0.",
    );
    expect(calls).toHaveLength(0);
  });
});

describe("cancelCheckoutSession", () => {
  it("posts with no body to the encoded session's expire path", async () => {
    const { client, calls } = fakeClient({ body: { data: { id: "cs 1", status: "expired" } } });

    const result = await client.cancelCheckoutSession(" cs 1 ", "cancel-1");

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/checkout/sessions/cs%201/expire");
    expect(call.headers["Idempotency-Key"]).toBe("cancel-1");
    expect(call.body).toBeUndefined();
    expect(result).toEqual({ id: "cs 1", status: "expired" });
  });

  it("makes up an idempotency key when none is given", async () => {
    const { client, calls } = fakeClient();
    await client.cancelCheckoutSession("cs_1");
    expect(calls[0]!.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects a blank session ID before sending", async () => {
    const { client, calls } = fakeClient();
    await expect(client.cancelCheckoutSession(" ")).rejects.toThrow("sessionId is required.");
    expect(calls).toHaveLength(0);
  });
});

describe("createPayment and createSubMerchantPayment", () => {
  const payment = {
    amount: 5000,
    currency: "MWK",
    customerPhone: " +265990000000 ",
    provider: "airtel",
    merchantOrderId: " ORDER-7 ",
    idempotencyKey: "order-7",
  };
  const requiredBody = {
    amount: 5000,
    currency: "MWK",
    customerPhone: "+265990000000",
    provider: "airtel",
    merchantOrderId: "ORDER-7",
  };

  it("createPayment posts the charge with the caller's key and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "TXN-1", status: "pending" } } });

    const result = await client.createPayment({
      ...payment,
      description: "Two goats",
      email: "chikondi@example.com",
      firstName: "Chikondi",
      lastName: "Banda",
      callbackUrl: "https://shop.example/primepay",
      metadata: { cart: "42" },
    });

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/payments/mobile-money");
    expect(call.headers["Idempotency-Key"]).toBe("order-7");
    expect(JSON.parse(call.body!)).toEqual({
      ...requiredBody,
      description: "Two goats",
      email: "chikondi@example.com",
      firstName: "Chikondi",
      lastName: "Banda",
      callbackUrl: "https://shop.example/primepay",
      metadata: { cart: "42" },
    });
    expect(result).toEqual({ reference: "TXN-1", status: "pending" });
  });

  it("createPayment leaves out the optional fields when they are not given", async () => {
    const { client, calls } = fakeClient();
    await client.createPayment(payment);
    expect(JSON.parse(calls[0]!.body!)).toEqual(requiredBody);
  });

  it("createSubMerchantPayment posts the same body to the encoded sub-merchant's path", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "TXN-2" } } });

    const result = await client.createSubMerchantPayment(" SUB 1 ", payment);

    const call = calls[0]!;
    expect(call.url).toBe("https://api.primepay.test/v1/sub-merchants/SUB%201/payments/mobile-money");
    expect(call.headers["Idempotency-Key"]).toBe("order-7");
    expect(JSON.parse(call.body!)).toEqual(requiredBody);
    expect(result).toEqual({ reference: "TXN-2" });
  });

  it("createSubMerchantPayment rejects a blank subMerchantCode before sending", async () => {
    const { client, calls } = fakeClient();
    await expect(client.createSubMerchantPayment(" ", payment)).rejects.toThrow("subMerchantCode is required.");
    expect(calls).toHaveLength(0);
  });

  // `describe.each` runs every check below for both methods.
  describe.each([
    ["createPayment", (client: Client, request: typeof payment) => client.createPayment(request)],
    ["createSubMerchantPayment", (client: Client, request: typeof payment) => client.createSubMerchantPayment("SUB-1", request)],
  ] as const)("%s", (_name, send) => {
    it.each(["currency", "customerPhone", "provider", "merchantOrderId", "idempotencyKey"] as const)(
      "rejects a blank %s before sending",
      async (field) => {
        const { client, calls } = fakeClient();
        await expect(send(client, { ...payment, [field]: " " })).rejects.toThrow(`${field} is required.`);
        expect(calls).toHaveLength(0);
      },
    );

    it.each([0, -100, Number.NaN])("rejects the amount %s before sending", async (amount) => {
      const { client, calls } = fakeClient();
      await expect(send(client, { ...payment, amount })).rejects.toThrow("amount must be a number greater than 0.");
      expect(calls).toHaveLength(0);
    });
  });
});

describe("refundPayment", () => {
  it("posts a partial refund with the caller's key and unwraps data", async () => {
    const { client, calls } = fakeClient({ body: { data: { reference: "RF-1", amount: 1000 } } });

    const result = await client.refundPayment(" TXN 1 ", { amount: 1000, reason: "Damaged", idempotencyKey: "refund-1" });

    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/payments/TXN%201/refunds");
    expect(call.headers["Idempotency-Key"]).toBe("refund-1");
    expect(JSON.parse(call.body!)).toEqual({ amount: 1000, reason: "Damaged" });
    expect(result).toEqual({ reference: "RF-1", amount: 1000 });
  });

  it("leaves out reason when it is not given", async () => {
    const { client, calls } = fakeClient();
    await client.refundPayment("TXN-1", { amount: 1000, idempotencyKey: "refund-1" });
    expect(JSON.parse(calls[0]!.body!)).toEqual({ amount: 1000 });
  });

  it("looks up the refundable amount first for a full refund", async () => {
    // The fake answers every request the same way, which is enough here: the GET reads
    // `refundable`, and the POST's answer is returned as is.
    const { client, calls } = fakeClient({ body: { data: { refundable: 3000, refunds: [] } } });

    await client.refundPayment("TXN-1", { idempotencyKey: "refund-all" });

    expect(calls).toHaveLength(2);
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.primepay.test/v1/payments/TXN-1/refunds");
    expect(calls[1]!.method).toBe("POST");
    expect(calls[1]!.headers["Idempotency-Key"]).toBe("refund-all");
    expect(JSON.parse(calls[1]!.body!)).toEqual({ amount: 3000 });
  });

  it.each([0, -5])("refuses a full refund when the refundable amount is %s", async (refundable) => {
    const { client, calls } = fakeClient({ body: { data: { refundable, refunds: [] } } });
    await expect(client.refundPayment("TXN-1", { idempotencyKey: "refund-all" })).rejects.toThrow(
      "Payment TXN-1 has nothing left to refund.",
    );
    expect(calls).toHaveLength(1); // only the lookup, no POST
  });

  it("throws PrimePayError when the lookup has no numeric refundable", async () => {
    const { client, calls } = fakeClient({ body: { data: { refunds: [] } } });
    const error = await catchPrimePayError(() => client.refundPayment("TXN-1", { idempotencyKey: "refund-all" }));
    expect(error.message).toContain("refundable");
    expect(calls).toHaveLength(1);
  });

  it.each([
    ["reference", " ", "refund-1"],
    ["idempotencyKey", "TXN-1", " "],
  ])("rejects a blank %s before sending", async (field, reference, idempotencyKey) => {
    const { client, calls } = fakeClient();
    await expect(client.refundPayment(reference, { amount: 1000, idempotencyKey })).rejects.toThrow(`${field} is required.`);
    expect(calls).toHaveLength(0);
  });

  it.each([0, -100, Number.NaN])("rejects the amount %s before sending", async (amount) => {
    const { client, calls } = fakeClient();
    await expect(client.refundPayment("TXN-1", { amount, idempotencyKey: "refund-1" })).rejects.toThrow(
      "amount must be a number greater than 0.",
    );
    expect(calls).toHaveLength(0);
  });
});

describe("createSubMerchantPaymentLink", () => {
  const link = { name: " Goat ", amount: 5000, idempotencyKey: "sub-link-1" };

  it("posts the link to the encoded sub-merchant's path with the caller's key", async () => {
    const { client, calls } = fakeClient({ body: { data: { id: "PL-9", url: "https://pay.example/PL-9" } } });

    const result = await client.createSubMerchantPaymentLink(" SUB 1 ", {
      ...link,
      description: "Healthy goat",
      collectEmail: true,
      usage: "once",
      expiresIn: "7d",
      items: [
        { name: "Goat", quantity: 1, unitAmount: 4500 },
        { name: "Rope", description: "2 m", quantity: 1, unitAmount: 500 },
      ],
    });

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/sub-merchants/SUB%201/payment-links");
    expect(call.headers["Idempotency-Key"]).toBe("sub-link-1");
    expect(JSON.parse(call.body!)).toEqual({
      name: "Goat",
      amount: 5000,
      collectEmail: true,
      description: "Healthy goat",
      usage: "once",
      expiresIn: "7d",
      items: [
        { name: "Goat", unitAmount: 4500, quantity: 1 },
        { name: "Rope", unitAmount: 500, quantity: 1, description: "2 m" },
      ],
    });
    expect(result).toEqual({ id: "PL-9", url: "https://pay.example/PL-9" });
  });

  it("defaults collectEmail to false and leaves out the optional fields", async () => {
    const { client, calls } = fakeClient();
    await client.createSubMerchantPaymentLink("SUB-1", link);
    expect(JSON.parse(calls[0]!.body!)).toEqual({ name: "Goat", amount: 5000, collectEmail: false });
  });

  it.each(["name", "idempotencyKey"] as const)("rejects a blank %s before sending", async (field) => {
    const { client, calls } = fakeClient();
    await expect(client.createSubMerchantPaymentLink("SUB-1", { ...link, [field]: " " })).rejects.toThrow(
      `${field} is required.`,
    );
    expect(calls).toHaveLength(0);
  });

  it("rejects a blank subMerchantCode before sending", async () => {
    const { client, calls } = fakeClient();
    await expect(client.createSubMerchantPaymentLink(" ", link)).rejects.toThrow("subMerchantCode is required.");
    expect(calls).toHaveLength(0);
  });

  it.each([0, -100, Number.NaN])("rejects the amount %s before sending", async (amount) => {
    const { client, calls } = fakeClient();
    await expect(client.createSubMerchantPaymentLink("SUB-1", { ...link, amount })).rejects.toThrow(
      "amount must be a number greater than 0.",
    );
    expect(calls).toHaveLength(0);
  });

  it("rejects an unknown usage before sending", async () => {
    const { client, calls } = fakeClient();
    // The cast lets the test pass a value TypeScript would refuse, as plain JavaScript could.
    const request = { ...link, usage: "twice" } as unknown as Parameters<Client["createSubMerchantPaymentLink"]>[1];
    await expect(client.createSubMerchantPaymentLink("SUB-1", request)).rejects.toThrow("usage must be 'once' or 'many'.");
    expect(calls).toHaveLength(0);
  });
});

describe("POST requests", () => {
  // `post` is private, so TypeScript would refuse `client.post(...)`. Tests may reach in with
  // a cast. Once you port a real POST method (e.g. createPayment), test through it instead.
  type WithPost = { post: (path: string, body?: unknown, idempotencyKey?: string) => Promise<unknown> };

  it("sends both key headers, the given idempotency key and a JSON body", async () => {
    const { client, calls } = fakeClient({ body: { data: { ok: true } } });

    const result = await (client as unknown as WithPost).post("payments/mobile-money", { amount: 100 }, "order-42");

    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.primepay.test/v1/payments/mobile-money");
    expect(call.headers["Authorization"]).toBe("Bearer sk_test_123");
    expect(call.headers["Secret-key"]).toBe("sk_test_123");
    expect(call.headers["Idempotency-Key"]).toBe("order-42");
    expect(call.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(call.body!)).toEqual({ amount: 100 });
    expect(result).toEqual({ ok: true });
  });

  it("generates a random idempotency key when none is given", async () => {
    const { client, calls } = fakeClient();
    const post = (client as unknown as WithPost).post.bind(client);

    await post("payment-links/abc/deactivate");
    await post("payment-links/abc/deactivate");

    const first = calls[0]!.headers["Idempotency-Key"];
    const second = calls[1]!.headers["Idempotency-Key"];
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(second).not.toBe(first);
    expect(calls[0]!.body).toBeUndefined();
    expect(calls[0]!.headers["Content-Type"]).toBeUndefined();
  });
});

describe("errors", () => {
  it("reads the nested error shape", async () => {
    const { client } = fakeClient({
      status: 404,
      body: { error: { code: "payment_not_found", message: "No such payment." } },
      headers: { "x-request-id": "req_abc" },
    });

    const error = await catchPrimePayError(() => client.getPayment("TXN-404"));

    expect(error.message).toBe("No such payment.");
    expect(error.code).toBe("payment_not_found");
    expect(error.statusCode).toBe(404);
    expect(error.requestId).toBe("req_abc");
    expect(error.body).toEqual({ error: { code: "payment_not_found", message: "No such payment." } });
    expect(error.name).toBe("PrimePayError");
  });

  it("reads the top-level error shape", async () => {
    const { client } = fakeClient({ status: 422, body: { code: "invalid_amount", message: "Amount too small." } });

    const error = await catchPrimePayError(() => client.getPayment("TXN-1"));

    expect(error.message).toBe("Amount too small.");
    expect(error.code).toBe("invalid_amount");
    expect(error.statusCode).toBe(422);
    expect(error.requestId).toBeUndefined();
  });

  it("reads an error given as a plain string", async () => {
    const { client } = fakeClient({ status: 401, body: { error: "Unauthorized" } });
    const error = await catchPrimePayError(() => client.getPayment("TXN-1"));
    expect(error.message).toBe("Unauthorized");
    expect(error.code).toBeUndefined();
  });

  it("uses a generic message for a JSON error without one", async () => {
    const { client } = fakeClient({ status: 500, body: { unexpected: true } });
    const error = await catchPrimePayError(() => client.getPayment("TXN-1"));
    expect(error.message).toBe("PrimePay request failed with HTTP 500.");
    expect(error.body).toEqual({ unexpected: true });
  });

  it("keeps the raw text of a non-JSON error", async () => {
    const { client } = fakeClient({ status: 502, text: "<html>Bad Gateway</html>", headers: { "x-request-id": "req_gw" } });

    const error = await catchPrimePayError(() => client.getPayment("TXN-1"));

    expect(error.message).toBe("PrimePay request failed with HTTP 502.");
    expect(error.statusCode).toBe(502);
    expect(error.requestId).toBe("req_gw");
    expect(error.body).toBe("<html>Bad Gateway</html>");
  });

  it("rejects a successful response that is not JSON", async () => {
    const { client } = fakeClient({ status: 200, text: "OK" });

    const error = await catchPrimePayError(() => client.getPayment("TXN-1"));

    expect(error.message).toBe("PrimePay returned a response that is not JSON.");
    expect(error.statusCode).toBe(200);
    expect(error.body).toBe("OK");
  });
});
