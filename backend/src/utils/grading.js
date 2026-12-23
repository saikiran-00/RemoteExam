function computeGrade(percentage, passed) {
  if (!passed) return "F"
  const p = Number(percentage) || 0
  if (p >= 90) return "O"
  if (p >= 80) return "A+"
  if (p >= 70) return "A"
  if (p >= 60) return "B+"
  if (p >= 50) return "B"
  if (p >= 45) return "C"
  return "P"
}

module.exports = { computeGrade }
