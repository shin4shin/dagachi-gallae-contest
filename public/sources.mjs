const keys={'관광명소':'travel-attractions','문화명소':'cultural','쇼핑':'shopping','테마파크·레저':'entertainment','세계유산':'travel-unesco','온욕시설':'bathhouses','온천·목욕':'bathhouses','숙소':'accommodations','카페':'cafes','음식점':'dining','캠핑장':'campsites','골프장':'golf-courses','한식':'dining-korean','일식':'dining-japanese','양식':'dining-western','중식':'dining-chinese','스터디카페':'study-cafes','공유 오피스':'workspaces'}
export const categoryKey=r=>r.key||(keys[r.cat]?'places-'+keys[r.cat]:null)
export const rankUrl=(key,locale='ja-jp')=>'https://www.genrank.com/'+locale+(key?'/c/'+encodeURIComponent(key):'')
