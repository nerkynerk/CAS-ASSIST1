declare module 'wink-naive-bayes-text-classifier' {
  export default function createClassifier(): {
    learn(tokens: string[], label: string): boolean;
    consolidate(): boolean;
    computeOdds(tokens: string[]): [string, number][];
  };
}
