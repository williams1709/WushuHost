async function refreshStatus(){
const badge=document.getElementById("serverStatus");
const value=document.getElementById("statusValue");
const players=document.getElementById("playerValue");
try{
const response=await fetch("/api/minecraft/status");
const data=await response.json();
if(data.success&&data.online){
badge.textContent="● SERVER ONLINE";
badge.style.background="#143c30";
badge.style.color="#75e5ae";
value.textContent="Online";
players.textContent=data.players||"Connected";
}else{
badge.textContent="● SERVER OFFLINE";
badge.style.background="#3c202b";
badge.style.color="#ff9aa9";
value.textContent="Offline";
players.textContent="Unavailable";
}
}catch(e){
badge.textContent="● CONNECTION ERROR";
badge.style.background="#3c202b";
badge.style.color="#ff9aa9";
value.textContent="Unavailable";
players.textContent="Unavailable";
}
}
refreshStatus();
setInterval(refreshStatus,10000);

