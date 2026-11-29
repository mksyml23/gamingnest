// Private, aggregate-only counter for explicit mock-ad starts.
// The document must be initialized before clients use updateDoc.
export function createMockAdCounter({ firestore, doc, updateDoc, increment }) {
  const counterRef = doc(firestore, 'private_metrics', 'aces_mock_ad');
  return () => updateDoc(counterRef, { clicks: increment(1) });
}
