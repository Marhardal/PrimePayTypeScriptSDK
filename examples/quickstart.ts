// Quickstart: list Malawi's mobile money operators, then look up one payment.
//
// Run it: put PRIMEPAY_BASE_URL and PRIMEPAY_SECRET_KEY in a .env file (copy .env.example),
// or set them in PowerShell:
//   $env:PRIMEPAY_BASE_URL = "https://..."; $env:PRIMEPAY_SECRET_KEY = "sk_test_..."
// then:
//   npm run example                       # lists operators
//   npm run example -- TXN-your-reference # also looks up that payment
//
// `npm run example` uses tsx, which runs a .ts file directly without a build step
// (a bit like `dotnet run` for a single file). It imports from ../src, so you see your edits
// immediately. Real users would write `import { Client } from "primepay"` instead.

import { Client, PrimePayError } from "../src/index.js";
// `import type` brings in a type only (interfaces vanish at runtime, so there is nothing else
// to import). Import from index.js, like real users would, not straight from client.ts.
import type { CheckoutSessionRequest, MerchantAccountTransferRequest, MobileMoneyPayoutRequest, PaymentLinkRequest, WalletTransferRequest } from "../src/index.js";
// import { MerchantAccountTransferRequest, MobileMoneyPayoutRequest, PaymentLinkRequest, CheckoutCustomer, CheckoutSessionRequest } from '../src/client';

// Load .env from the current folder into process.env, if the file exists (built into Node,
// no package needed). Variables already set in the shell are kept.
try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: use the shell's environment variables only.
}

// process.env is Environment.GetEnvironmentVariable. Values are `string | undefined`.
const baseUrl = process.env.PRIMEPAY_BASE_URL;
const secretKey = process.env.PRIMEPAY_SECRET_KEY;

if (!baseUrl || !secretKey) {
  console.error("Set PRIMEPAY_BASE_URL and PRIMEPAY_SECRET_KEY in a .env file or your shell (see README.md).");
  process.exit(1);
}
if (baseUrl.includes("primepay.example") || secretKey.includes("replace_me")) {
  console.error("PRIMEPAY_BASE_URL / PRIMEPAY_SECRET_KEY still hold the placeholders from .env.example.");
  console.error("Replace them with your real PrimePay API host and test secret key.");
  process.exit(1);
}

const client = new Client({ baseUrl, secretKey });

// An ES module can `await` at the top level, so there is no need for an async Main().
try {
  const operators = await client.listOperators("MW");
  console.log("Operators in Malawi:");
  console.table(operators);

  // process.argv is like `string[] args`, but starts with the node and script paths.
  const reference = "TXN-H35VB5HTEHYK";
  if (reference) {
    const payment = await client.getPayment(reference);
    console.log(`Payment ${reference}:`, payment);
  }

  const orderId = "0rder-1";
  if (orderId){
    const payment = await client.getPaymentByOrderId(orderId);
    console.log(`Payment ${orderId}:`, payment)
  }

  const provider = "TNM";
  const phone = "+265881527116"

  if (provider && phone) {
    const lookupphone = await client.getMobileMoneyPhone(provider, phone);
    console.log(`Look up Phone: ${phone} with Provider: ${provider}`, lookupphone)
  }

  const banks = await client.getBanks();
  console.log("List of banks", banks);

  const refundReference = "RFD-f46bb0cfce294e6fbafc93d2feea45e7";
  if (refundReference) {
    // const refunds = await client.getRefunds(refundReference);
    // console.log(`Refund for ${refundReference}`, refunds);
    
    const refund = await client.getRefund(refundReference);
    console.log(`Refund for ${refundReference}`, refund);
  }

  const payoutRef = "PO-3a461ed3473447e080fd71079277e0f8";
  if (payoutRef) {
    const payout = await client.getPayout(payoutRef);
    console.log(`Payout Reference: ${payoutRef}`, payout);
  }

  // const accountCode = "31127303";
  // if (accountCode) {
  //   const merchantAccount = await client.getMerchantAccount(accountCode);
  //   console.log(`Merchant Account Code: ${accountCode}`, merchantAccount);
  // }

  const Phone = "+265998784631";
  if (Phone) {
    const wallet = await client.getWallet(Phone);
    console.log(`Wallet Account ${Phone}`, wallet);
  }

  const transferReference = "TRW-81399592cbdf4fed8fc88d9912645a27";
  if (transferReference) {
    const transfer = await client.getTransfer(transferReference);
    console.log(`Transfer Reference ${transferReference} Details: `, transfer)
  }

  const paymentLinkId = "e21c8922-9c51-4fef-b69e-b26d7ec9cd57";
  if (paymentLinkId) {
    const paymentLink = await client.getPaymentLink(paymentLinkId);
    console.log(`Payment Link ID ${paymentLinkId}`, paymentLink);
  }

  // THIS MOVES MONEY every time the example runs. The fixed idempotency key means PrimePay
  // carries it out only once: reruns get the same transfer back instead of sending again.
  // Change the key only when you really want a new transfer.
  //
  // An interface is not a class, so there is no `new`: write an object literal and the
  // compiler checks it has every required field (try deleting `currency` to see the error).
  const walletRequest: WalletTransferRequest = {
    amount: 100,
    currency: "MWK",
    phone: Phone,
    description: "SDK quickstart test",
    idempotencyKey: "quickstart-wallet-transfer-1",
  };
  const walletTransfer = await client.transferToWallet(walletRequest);
  console.log("Wallet transfer", walletTransfer);

  const merchantTransferRequest: MerchantAccountTransferRequest = {
    amount: 100,
    currency: "MWK",
    description: "SDK quickstart test",
    idempotencyKey: "quickstart-merchant-transfer-2",
    accountCode: "52361480",
    // 52361480 is one of your own accounts (getMerchantAccount says recipientType: "own_account"),
    // and PrimePay rejects "other_account" for it. Use the value the lookup returns.
    recipientType: "own_account",
  } 

  const MerchantTransfer = await client.transferToMerchantAccount(merchantTransferRequest);
  console.log("Merchant transfer", MerchantTransfer);

  // const checkOutID = "";
  // if (checkOutID) {
  //   const checkout = await client.getCheckOutSession(checkOutID);
  //   console.log(`Checkout Session ID ${checkOutID}`, checkout);
  // }

  // 💸 Sends real money. Commented out so running the example doesn't pay out each time.
  // Before turning it back on: use a key that names this one payout (not the phone number),
  // and check the provider code with listOperators (probably lowercase "airtel").
  // const mobilePayoutReq : MobileMoneyPayoutRequest = {
  //   amount: 100,
  //   currency: "MWK",
  //   provider: "Airtel",
  //   phone: "+265998784631",
  //   reference: "12345",
  //   idempotencyKey: "265998784631"
  // }
  // const MobileMoneyPayoutRequest = await client.payMobileMoney(mobilePayoutReq);
  // console.log("Pay Mobile Money ", MobileMoneyPayoutRequest);

  const paymentLinkRequest: PaymentLinkRequest = {
    name : "Payment Link",
    amount : 100,
    description: "Pay for goats."
  }
  // `await` waits for the Promise (like awaiting a Task in C#). Without it you get the
  // Promise itself, which has no `.id`, and the three calls would race each other.
  const createPaymentlink = await client.createPaymentLink(paymentLinkRequest);
  console.log("Payment Link ", createPaymentlink);

  // PrimePayObject fields are typed `unknown` (like `object` in C#), so check the ID is a
  // string before passing it on. The check also narrows its type to string.
  const newLinkId = createPaymentlink["id"];
  if (typeof newLinkId !== "string") {
    throw new Error("The new payment link has no string 'id'; check the response printed above.");
  }

  const deactivatePaymentlink = await client.deactivatePaymentLink(newLinkId);
  console.log("Deactivate a Payment Link for ", deactivatePaymentlink);

  const reactivePaymentLink = await client.reactivatePaymentLink(newLinkId);
  console.log("Reactivate a Payment Link for ", reactivePaymentLink);

  const createCheckout : CheckoutSessionRequest = {
    amount: 100, 
    currency: "MWK",
    reference: "1234",
    description: "NA",
    returnUrl: "https://docs.primepay.mw/api-reference/transfers/transfer-to-a-merchant-account",
    cancelUrl: "https://docs.primepay.mw/api-reference/transfers/transfer-to-a-merchant-account",
    idempotencyKey: "0987654321"
  } 
  // `await` again: without it you print the Promise ("Promise { <pending> }"), not the session.
  const checkoutSession = await client.createCheckoutSession(createCheckout);
  console.log("Created a checkout Session ", checkoutSession);

} catch (err) {
  if (err instanceof PrimePayError) {
    console.error(`PrimePay error: ${err.message}`, {
      code: err.code,
      statusCode: err.statusCode,
      requestId: err.requestId,
      // The full response: for validation errors it usually says which field is wrong.
      body: err.body,
    });
    process.exit(1);
  }
  // fetch reports network problems as "fetch failed" and puts the real reason in `cause`
  // (like an InnerException), e.g. ENOTFOUND for a wrong host name.
  if (err instanceof Error && (err.name === "TimeoutError" || err.message === "fetch failed")) {
    const cause = err.cause instanceof Error ? err.cause.message : err.message;
    console.error(`Could not reach PrimePay at ${baseUrl}: ${cause}`);
    console.error("Check PRIMEPAY_BASE_URL (the API host, without /v1) and your network connection.");
    process.exit(1);
  }
  throw err;
}
