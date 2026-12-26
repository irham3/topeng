/** Contract ABIs and the OpenFour create call, shared by the web app and the demo seeder. */
import { encodeAbiParameters, encodePacked, keccak256, parseAbi, parseAbiParameters, type Address, type Hex } from "viem";

export const coreAbi = parseAbi([
  "function createToken(bytes createArgs, bytes signature) payable returns (address)",
  "function buyByBudget(address token, uint256 maxPay, uint256 minOut, uint256 options, bytes proof) payable",
  "error CoreErrBudgetNotExecutable()",
  "function signer() view returns (address)",
  "function setSigner(address)",
  "error CoreErrTradeRejected()",
]);

export const recordsAbi = parseAbi([
  "function attachFresh(address token, uint256 nextInner)",
  "function attachProven(address token, uint256 tier, uint256 root, uint256 nullifier, uint256 nextInner, bytes proof)",
  "function settle(address token)",
  "function launches(address token) view returns (uint256 nextInner, uint64 attachedAt, uint32 tier, bool settled)",
  "function unusedRecords(uint256 tier) view returns (uint256)",
  "function SETTLE_DEADLINE() view returns (uint256)",
  "function root() view returns (uint256)",
  "function nullifierUsed(uint256 nullifier) view returns (bool)",
  "event Attached(address indexed token, uint256 tier)",
  "event Spent(uint256 nullifier)",
  "event Settled(address indexed token, bool graduated)",
  "event RecordAdded(uint256 indexed index, uint256 leaf, uint256 tier)",
  "error NotCreator()",
  "error WrongPreset()",
  "error RaiseTooSmall()",
  "error AlreadyAttached()",
  "error UnknownRoot()",
  "error NullifierSpent()",
  "error SetTooSmall(uint256 unused, uint256 required)",
  "error BadProof()",
  "error NotSettleable()",
  "error AlreadySettled()",
  "error NotAttached()",
]);

export const tokenAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function tokenPhase() view returns (uint8)",
  "function creator() view returns (address)",
  "function lockedUntil() view returns (uint256)",
]);

export const wbnbAbi = parseAbi([
  "function deposit() payable",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

/** OpenFour `Phase.Migrated`. */
export const PHASE_MIGRATED = 3;

export interface LaunchSpec {
  presetId: bigint;
  requestId: bigint;
  validUntil: bigint;
  name: string;
  symbol: string;
  raiseAmount: bigint;
  wbnb: Address;
}

export const createArgsParams = parseAbiParameters(
  "(uint256 requestId, uint256 presetId, uint256 validTimestamp, uint256 createFee, uint256 presaleQuote, bool antiSniperEnabled, address partner, (string name, string symbol, string tokenUri, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, bytes32 tokenSalt, bytes tokenParams, bytes vaultParams, bytes curveParams, bytes tradeParams, bytes migrateParams, bytes customDataParams) initParams)",
);

const ZERO_WORD: Hex = `0x${"0".repeat(64)}`;

export function encodeCreateArgs(spec: LaunchSpec): Hex {
  return encodeAbiParameters(createArgsParams, [
    {
      requestId: spec.requestId,
      presetId: spec.presetId,
      validTimestamp: spec.validUntil,
      createFee: 0n,
      presaleQuote: 0n,
      antiSniperEnabled: false,
      partner: "0x0000000000000000000000000000000000000000",
      initParams: {
        name: spec.name,
        symbol: spec.symbol,
        tokenUri: "",
        maxSupply: 10n ** 28n,
        saleAmount: 8n * 10n ** 27n,
        raiseAmount: spec.raiseAmount,
        quoteAsset: spec.wbnb,
        tokenSalt: ZERO_WORD,
        tokenParams: "0x",
        vaultParams: "0x",
        curveParams: "0x",
        tradeParams: "0x",
        migrateParams: "0x",
        customDataParams: "0x",
      },
    },
  ]);
}

/** The message OpenFour's create signer signs (EIP-191 over this hash). */
export function createDigest(chainId: number, creator: Address, createArgs: Hex): Hex {
  return keccak256(
    encodePacked(
      ["string", "uint256", "address", "bytes32"],
      ["createOpenFourToken", BigInt(chainId), creator, keccak256(createArgs)],
    ),
  );
}
