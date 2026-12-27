export const EU_ALLERGENS = [
  "Céréales contenant du gluten", "Crustacés", "Œufs", "Poissons", "Arachides", "Soja", "Lait", "Fruits à coque", "Céleri", "Moutarde", "Graines de sésame", "Anhydride sulfureux et sulfites", "Lupin", "Mollusques",
];
const normalize = (v) => String(v ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const UNITS = {
  g: ["mass", 1], gramme: ["mass", 1], grammes: ["mass", 1], kg: ["mass", 1000], kilo: ["mass", 1000],
  ml: ["volume", 1], cl: ["volume", 10], l: ["volume", 1000], litre: ["volume", 1000], litres: ["volume", 1000],
  piece: ["count", 1], pieces: ["count", 1], unite: ["count", 1], u: ["count", 1], carton: ["package", 1], boite: ["package", 1], paquet: ["package", 1],
};
export function conversionFactor(from, to, { weightPerPiece } = {}) {
  const a=normalize(from),b=normalize(to); if(a===b)return 1;
  const src=UNITS[a],dst=UNITS[b]; if(!src||!dst)return null;
  if(src[0]===dst[0]&&src[0]!=="package")return src[1]/dst[1];
  if(weightPerPiece&&src[0]==="count"&&dst[0]==="mass"){const grams=Number(weightPerPiece);return Number.isFinite(grams)&&grams>0?grams/dst[1]:null;}
  if(weightPerPiece&&src[0]==="package"&&dst[0]==="mass"){const grams=Number(weightPerPiece);return Number.isFinite(grams)&&grams>0?grams/dst[1]:null;}
  return null;
}
export function packageQuantityInBase({quantity,packageUnit,baseUnit,weightPerPiece}) {
  const q=Number(quantity); if(!Number.isFinite(q)||q<=0)return null;
  if(normalize(packageUnit)==="carton"||normalize(packageUnit)==="boite"||normalize(packageUnit)==="paquet") {
    if(!weightPerPiece||!Number.isFinite(Number(weightPerPiece))||Number(weightPerPiece)<=0)return null;
    return q*Number(weightPerPiece)*(normalize(baseUnit)==="kg"?0.001:normalize(baseUnit)==="l"?0.001:1);
  }
  const factor=conversionFactor(packageUnit,baseUnit,{weightPerPiece}); return factor===null?null:q*factor;
}
export function effectiveUnitPrice(ingredient) {
  const packagePrice=Number(ingredient?.prixAchatConditionnementHT);
  if(!(packagePrice>0))return Number(ingredient?.prixUnitaireHT)||0;
  const qty=packageQuantityInBase({quantity:ingredient.quantiteConditionnement,packageUnit:ingredient.uniteConditionnement||ingredient.uniteAchat,baseUnit:ingredient.unite,weightPerPiece:ingredient.poidsUnitaire});
  return qty?packagePrice/qty:Number(ingredient?.prixUnitaireHT)||0;
}
export function netQuantity(grossQuantity, yieldPercent=100) {
  const gross=Number(grossQuantity),yieldRatio=Number(yieldPercent)/100;
  if(!Number.isFinite(gross)||gross<0||!Number.isFinite(yieldRatio)||yieldRatio<=0||yieldRatio>1)return null;
  return gross*yieldRatio;
}
export function grossQuantityForNet(netQty,yieldPercent=100) {
  const net=Number(netQty),ratio=Number(yieldPercent)/100;
  if(!Number.isFinite(net)||net<0||!Number.isFinite(ratio)||ratio<=0||ratio>1)return null;
  return net/ratio;
}
export function propagatedAllergens(recipe, recipes, ingredients, stack=[]) {
  if(stack.includes(recipe.id))return [];
  const next=[...stack,recipe.id], found=new Set(recipe.allergenes||[]);
  for(const line of recipe.ingredients||[]) {
    if(line.recetteId){const child=recipes.find(r=>r.id===line.recetteId);if(child)for(const a of propagatedAllergens(child,recipes,ingredients,next))found.add(a);}
    else {const ing=ingredients.find(i=>i.id===line.ingredientId);for(const a of ing?.allergenes||[])found.add(a);}
  }
  return EU_ALLERGENS.filter(a=>found.has(a));
}
