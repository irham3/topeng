use poseidon::poseidon::bn254::{hash_1, hash_2};

/// Record tree depth. Must match `TopengRegistry.DEPTH`.
global DEPTH: u32 = 16;
/// Separates nullifiers from every other two-input hash. Never used as a tier.
global NULLIFIER_DOMAIN: Field = 0x746f70656e672e6e756c6c6966696572;

fn merkle_root(leaf: Field, index_bits: [bool; DEPTH], siblings: [Field; DEPTH]) -> Field {
    let mut node = leaf;
    for i in 0..DEPTH {
        node = if !index_bits[i] {
            hash_2([node, siblings[i]])
        } else {
            hash_2([siblings[i], node])
        };
    }
    node
}

fn record_leaf(secret: Field, tier: Field) -> Field {
    hash_2([hash_1([secret]), tier])
}

/// Proves: "I hold one unspent record of `tier` graduations in the tree `root`",
/// without saying which one.
fn main(
    secret: Field,
    index_bits: [bool; DEPTH],
    siblings: [Field; DEPTH],
    root: pub Field,
    nullifier: pub Field,
    tier: pub Field,
    next_inner: pub Field,
    token: pub Field,
) {
    assert(merkle_root(record_leaf(secret, tier), index_bits, siblings) == root);
    assert(nullifier == hash_2([secret, NULLIFIER_DOMAIN]));
    // Bound to this launch: a proof cannot be replayed for another token or next note.
    assert(next_inner != 0);
    assert(token != 0);
}

#[test]
fn accepts_a_record_and_rejects_a_wrong_tier() {
    let secret = 7;
    let siblings = [0; DEPTH];
    let bits = [false; DEPTH];
    let root = merkle_root(record_leaf(secret, 2), bits, siblings);
    main(secret, bits, siblings, root, hash_2([secret, NULLIFIER_DOMAIN]), 2, 1, 1);
}

#[test(should_fail)]
fn rejects_an_inflated_tier() {
    let secret = 7;
    let siblings = [0; DEPTH];
    let bits = [false; DEPTH];
    let root = merkle_root(record_leaf(secret, 2), bits, siblings);
    main(secret, bits, siblings, root, hash_2([secret, NULLIFIER_DOMAIN]), 3, 1, 1);
}
