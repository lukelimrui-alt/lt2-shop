--[[
    LT2 -> SHOP BALANCE SYNC v2 (executor script)
    - pushes instantly whenever your cash changes
    - heartbeat every 3s in case a change was missed
    - survives respawns (reconnects to the new YouCash value)

    Setup:
      1. On the shop, Account tab, link your username and copy the token
      2. Paste it into TOKEN below
      3. Execute in LT2 with Madium
    Stop: getgenv().LT2SyncUnload()
]]
local TOKEN = "PASTE_YOUR_TOKEN_HERE"
local API = "http://localhost:8080/api/balance"
local HEARTBEAT = 3

local HttpService = game:GetService("HttpService")
local plr = game:GetService("Players").LocalPlayer
getgenv().LT2SyncOn = true

local function requestFn()
    return (syn and syn.request) or (http and http.request) or http_request or request
end

local lastSent = -1
local function push(force)
    local cash = plr:FindFirstChild("YouCash")
    if not cash then return end
    if not force and cash.Value == lastSent then return end
    local fn = requestFn()
    if not fn then return end
    local ok = pcall(fn, {
        Url = API,
        Method = "POST",
        Headers = { ["Content-Type"] = "application/json" },
        Body = HttpService:JSONEncode({ token = TOKEN, balance = cash.Value }),
    })
    if ok then lastSent = cash.Value end
end

task.spawn(function()
    local watched
    while getgenv().LT2SyncOn do
        local cash = plr:FindFirstChild("YouCash")
        if cash and cash ~= watched then
            watched = cash
            cash.Changed:Connect(function()
                if getgenv().LT2SyncOn then task.spawn(push) end
            end)
        end
        pcall(push)
        task.wait(HEARTBEAT)
    end
end)

getgenv().LT2SyncUnload = function()
    getgenv().LT2SyncOn = false
    print("[LT2Sync] unloaded")
end
print("[LT2Sync] v2 running - instant on change, heartbeat " .. HEARTBEAT .. "s")
