/** 发球方分数为偶数时在右发球区，奇数时在左发球区。 */
export function serviceCourtForScore(serverScore: number): "right" | "left" {
  return serverScore % 2 === 0 ? "right" : "left";
}
