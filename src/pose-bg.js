export function localDayIndex(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}

export function poseIndex(date) {
  return (localDayIndex(date) % 6 + 6) % 6;
}
