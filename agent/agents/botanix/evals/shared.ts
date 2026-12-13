import { defineEval } from "eve/evals";

/** One purchasing request and the answer a correct reply must agree with. */
export function supplierCase(prompt: string, expected: string) {
  return defineEval({
    description: prompt,
    async test(t) {
      const turn = await t.send(prompt);
      t.succeeded();
      t.judge(
        "output.response recommends the same suppliers, quantities, prices and total as output.reference. A different split or a different total is wrong.",
        { on: { response: turn.reply ?? "", reference: expected } },
      )
        .label("correct")
        .gate(0.8);
    },
  });
}
