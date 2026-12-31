import assert from "node:assert/strict";
import test from "node:test";
import { blankPage, websiteLink, publicWorks, genreList } from "../utils/artist-page.ts";
import { returnPath } from "../utils/navigation.ts";

test("public page starts without private details, tags are optional and deduplicated", () => {
  assert.equal(blankPage("artist","").name,"");
  assert.equal(blankPage("artist","").avatar,null);
  assert.deepEqual(genreList("后摇， 氛围电子、后摇, 实验 "),["后摇","氛围电子","实验"]);
  assert.deepEqual(genreList(" "),[]);
  assert.equal(returnPath("/following?token=private"),"/following");
  assert.equal(returnPath("/artists/abc-1"),"/artists/abc-1");
});

test("external artist websites use HTTPS and display the actual host", () => {
  for (const value of ["","bad","http://demo.org","javascript:confirm(1)","//demo.org",
    "https://first.org@other.invalid","https://demo.org\\path","https://bad url"]) {
    assert.equal(websiteLink(value),null);
  }
  assert.equal(websiteLink(" https://Example.org/音乐 ")?.hostname,"example.org");
});

test("pick moves once to the front and falls back to newest public work after takedown", () => {
  const rows = ["published","draft","blocked","published"].map((status,id) => ({id:id+1,status,created_by:"a"}));
  rows.push({id:5,status:"published",created_by:"b"});
  assert.deepEqual(publicWorks(rows,"a",4).map(t=>t.id),[4,1]);
  for(const id of [2,3,5,null]) assert.deepEqual(publicWorks(rows,"a",id).map(t=>t.id),[1,4]);
  assert.deepEqual(publicWorks(rows,"c",1),[]);
});
