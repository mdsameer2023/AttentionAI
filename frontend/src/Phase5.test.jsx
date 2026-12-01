import React from "react";
import {afterEach,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import {Sessions} from "./Pages";
import {dateQuery} from "./DateFilter";

afterEach(()=>{cleanup();vi.unstubAllGlobals()});

it("converts inclusive local dates to exclusive UTC query boundaries",()=>{
  const params=dateQuery("custom","2026-12-01","2026-12-01");
  expect(params.get("start")).toBe(new Date(2026,11,1).toISOString());
  expect(params.get("end")).toBe(new Date(2026,11,2).toISOString());
});

it("uses saved rows, server pagination, and the same filters for history and export",async()=>{
  const requests=vi.fn(async url=>{
    if(url.includes("export"))return {ok:false,status:503,json:async()=>({error:"Export unavailable"})};
    const empty=url.includes("offset=20");
    return {ok:true,json:async()=>({
      items:empty?[]:[{id:"custom-id",started:100,duration:5,durations:{Focused:0,Distracted:0,Drowsy:0},
        longest_streak:0,status:"interrupted",average_score:null}],has_more:!empty,
    })};
  });
  vi.stubGlobal("fetch",requests);
  const notify=vi.fn();
  render(<MemoryRouter><Sessions notify={notify}/></MemoryRouter>);
  expect(await screen.findByText("Insufficient data")).toBeTruthy();
  fireEvent.click(screen.getByText("Next"));
  await vi.waitFor(()=>expect(requests.mock.calls.some(([url])=>url.includes("offset=20"))).toBe(true));
  fireEvent.change(screen.getByLabelText("Sort sessions"),{target:{value:"oldest"}});
  fireEvent.click(screen.getByText("Export Analytics CSV"));
  await vi.waitFor(()=>expect(notify).toHaveBeenCalledWith("Export unavailable"));
  expect(requests.mock.calls.some(([url])=>url.includes("export/sessions.csv?sort=oldest"))).toBe(true);
});
