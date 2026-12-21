// Réduit une photo prise au téléphone (souvent 3 à 5 Mo) avant de la stocker.

export async function reduirePhoto(fichier: Blob, cote = 800, qualite = 0.8): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(fichier);
    const echelle = Math.min(1, cote / Math.max(bitmap.width, bitmap.height));
    const l = Math.round(bitmap.width * echelle);
    const h = Math.round(bitmap.height * echelle);
    const canvas = document.createElement('canvas');
    canvas.width = l;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, l, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', qualite));
    return blob ?? fichier;
  } catch {
    return fichier; // format non décodable : on garde l'original
  }
}
