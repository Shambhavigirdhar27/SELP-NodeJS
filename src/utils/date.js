export function overlaps(aStart, aEnd, bStart, bEnd) {
    const A = new Date(aStart).getTime();
    const B = new Date(aEnd).getTime();
    const C = new Date(bStart).getTime();
    const D = new Date(bEnd).getTime();
    return A <= D && C <= B;
}