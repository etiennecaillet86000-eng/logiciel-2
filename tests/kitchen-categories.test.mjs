import test from 'node:test';
import assert from 'node:assert/strict';
import { manageCategory } from '../src/modules/restaurant/kitchenCategories.mjs';
test('catégories cuisine: création, renommage propagé, réaffectation et ordre',()=>{
 const d={familles:['B.O.F','Viandes'],ingredients:[{id:'i',famille:'Viandes'}],categoriesRecettes:['Plats','Dessert'],recettes:[{id:'r',categorie:'Plats'}]};
 manageCategory(d,'famille','rename',{from:'Viandes',label:'Boucherie'});assert.equal(d.ingredients[0].famille,'Boucherie');
 manageCategory(d,'famille','create',{label:'Poisson'});manageCategory(d,'famille','move',{from:'Poisson',delta:-1});assert.deepEqual(d.familles,['B.O.F','Poisson','Boucherie']);
 manageCategory(d,'famille','delete',{from:'Boucherie',reassignTo:'B.O.F'});assert.equal(d.ingredients[0].famille,'B.O.F');
 manageCategory(d,'recette','rename',{from:'Plats',label:'Cuisine'});assert.equal(d.recettes[0].categorie,'Cuisine');
 manageCategory(d,'recette','delete',{from:'Cuisine',reassignTo:'Dessert'});assert.equal(d.recettes[0].categorie,'Dessert');
});
test('suppression catégorie sans réaffectation valide rejetée',()=>{const d={categoriesRecettes:['A','B'],recettes:[],familles:[],ingredients:[]};assert.throws(()=>manageCategory(d,'recette','delete',{from:'A'}));});
