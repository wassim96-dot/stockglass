import json,random,sys; sys.path.insert(0,'scripts'); import decision as D
T=D.load_routes('data/sector-routes.json'); M=json.load(open('backtest/data/members.json'))['rows']
ok=[m for m in M if (R:=D.route(T,m['sym'],m['sector'],m['industry'])) and R['model'] not in('bank','insurer','needs')]
random.Random(20261226).shuffle(ok_:=sorted(ok,key=lambda m:m['sym'])); pick=sorted(m['sym'] for m in ok_[:50])
json.dump({'seed':20261226,'eligible':len(ok),'draw':pick},open('backtest/us50.json','w')); print(len(ok),pick)
