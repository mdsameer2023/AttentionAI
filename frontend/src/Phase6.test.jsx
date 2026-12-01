import React from "react";
import {afterEach,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import {SettingsPage} from "./Pages";
import {readCameraPreferences,readTheme,writePreference} from "./browserPreferences";

afterEach(()=>{cleanup();vi.unstubAllGlobals()});

it("recovers invalid browser settings and retains changes when storage fails",()=>{
  vi.stubGlobal("localStorage",{
    getItem:key=>key==="theme"?"invalid":null,
    setItem:()=>{throw new Error("unavailable")},
  });
  expect(readTheme()).toBe("dark");
  writePreference("attentionai.overlay","false");
  expect(readCameraPreferences().overlay).toBe(false);
  writePreference("attentionai.overlay","true");
});

function settings(overrides={}) {
  const props={settings:{fps:10,mirror:true,resolution:640,ear_threshold:.21,weights:[.3,.25,.25,.2]},
    setSettings:vi.fn(),notify:vi.fn(),theme:"dark",setTheme:vi.fn(),reduced:false,setReduced:vi.fn(),
    cameraPreferences:{overlay:true,saveHistory:true},updateCameraPreferences:vi.fn(),
    settingsError:"",clearSettingsError:vi.fn(),...overrides};
  render(<MemoryRouter><SettingsPage {...props}/></MemoryRouter>);
  return props;
}

it("applies browser preference controls and saves the backend draft",async()=>{
  const fetch=vi.fn(async()=>({ok:true,json:async()=>({mirror:false})}));
  vi.stubGlobal("fetch",fetch);
  const props=settings();
  fireEvent.change(screen.getByLabelText("Color theme"),{target:{value:"system"}});
  fireEvent.click(screen.getByLabelText("Reduce motion"));
  fireEvent.click(screen.getByLabelText("Show landmark overlay by default"));
  fireEvent.click(screen.getByLabelText("Save new monitoring sessions on this browser"));
  fireEvent.click(screen.getByLabelText("Mirror camera preview"));
  fireEvent.click(screen.getByText("Save preferences"));
  await waitFor(()=>expect(props.setSettings).toHaveBeenCalledWith({mirror:false}));
  expect(props.setTheme).toHaveBeenCalledWith("system");
  expect(props.setReduced).toHaveBeenCalledWith(true);
  expect(props.updateCameraPreferences).toHaveBeenCalledWith({overlay:false});
  expect(props.updateCameraPreferences).toHaveBeenCalledWith({saveHistory:false});
  expect(JSON.parse(fetch.mock.calls[0][1].body).mirror).toBe(false);
});

it("checks active sessions before deleting history and keeps the dialog open on failure",async()=>{
  const fetch=vi.fn(async()=>({ok:true,json:async()=>({items:[{id:"running"}]})}));
  vi.stubGlobal("fetch",fetch);
  settings();
  const trigger=screen.getByText("Delete all session data");
  trigger.focus();
  fireEvent.click(trigger);
  expect(document.activeElement.textContent).toBe("Cancel");
  fireEvent.click(screen.getByText("Delete permanently"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/End active/);
  expect(fetch.mock.calls.every(([,options])=>options.method==="GET")).toBe(true);
  fireEvent.keyDown(window,{key:"Escape"});
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});
