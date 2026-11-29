"""Build the standing Jerry study. Run with Python, NumPy, SciPy and scikit-image."""
from pathlib import Path
import json
import struct
import sys
import numpy as np
from scipy.interpolate import PchipInterpolator, make_interp_spline
from skimage.measure import marching_cubes

sun = '--sun' in sys.argv
DEST = Path(__file__).with_name('sunbathing.glb' if sun else 'jerry.glb')
FUR, CREAM, INK = 'ac6431', 'edb784', '402923'
parts = []
def linear(hexcolor):
    s = np.array(list(bytes.fromhex(hexcolor))) / 255
    return np.where(s < .04045, s / 12.92, ((s + .055) / 1.055)**2.4)
def norm(v):
    return v / np.maximum(1e-10, np.linalg.norm(v, axis=-1, keepdims=True))
def mix(a,b,k):
    return a + (b-a)*np.clip(k,0,1)[...,None]
def ell(p,center,radii):
    q = (p-center)/radii
    k = np.linalg.norm(q,axis=-1)
    return k*(k-1)/np.maximum(1e-8,np.linalg.norm(q/radii,axis=-1))
def join(a,b,r):
    return np.minimum(a,b)-.25*r*np.maximum(1-abs(a-b)/r,0)**2
def limb(p,points,radii):
    result = np.full(p.shape[:-1],10.)
    for a,b,r,s in zip(points,points[1:],radii,radii[1:]):
        a,b=np.array(a),np.array(b); d=b-a
        u=np.clip(((p-a)*d).sum(-1)/(d@d),0,1)
        result=np.minimum(result,np.linalg.norm(p-a-u[...,None]*d,axis=-1)-(r+(s-r)*u))
    return result

# A single head coordinate system for the skull, pinnae, eyes and face.
def rotation(axis,deg):
    a=np.deg2rad(deg);c,s=np.cos(a),np.sin(a)
    return np.array({'x':[[1,0,0],[0,c,-s],[0,s,c]],'y':[[c,0,s],[0,1,0],[-s,0,c]],'z':[[c,-s,0],[s,c,0],[0,0,1]]}[axis])
headR=rotation('z',-5)@rotation('y',-6)@rotation('x',-8)
headAt=np.array([-.012,1.625,.008])
if sun:
    headR=rotation('z',-7)@rotation('y',13)@rotation('x',36)
    headAt=np.array([-.010,1.54,.438])

def register(name,p,n,tri,col,head=False):
    if isinstance(col,str):col=np.broadcast_to(linear(col),p.shape)
    if head:p,n=p@headR.T+headAt,n@headR.T
    if sun:
        # Author the pose with z up, then export it in glTF's y-up frame.
        p=np.stack([p[:,0],p[:,2],.86-p[:,1]],axis=1)
        n=np.stack([n[:,0],n[:,2],-n[:,1]],axis=1)
    idx=np.asarray(tri).reshape(-1,3).copy()
    a,b,c=p[idx[:,0]],p[idx[:,1]],p[idx[:,2]]
    flip=(np.cross(b-a,c-a)*n[idx].mean(1)).sum(-1)<0
    idx[flip]=idx[flip][:,[0,2,1]]
    parts.append((name,p,n,idx,col))
def sculpt(name,field,color,bounds,step,head=False):
    origin=np.array(bounds[0])
    axes=[np.arange(a,b+step,step,dtype='f') for a,b in zip(*bounds)]
    grid=np.stack(np.meshgrid(*axes,indexing='ij'),axis=-1)
    d=field(grid)
    assert all(np.take(d,i,axis=k).min()>0 for k in range(3) for i in [0,-1]),name
    v,f,n,_=marching_cubes(d,0,spacing=(step,)*3,allow_degenerate=False)
    v+=origin
    register(name,v,-n,f,color(v) if callable(color) else color,head)
def param(name,func,nu,nv,head=False):
    u,v=np.meshgrid(np.linspace(0,1,nu+1),np.linspace(0,1,nv+1),indexing='ij')
    p,c=func(2*np.pi*u,v)
    face=np.cross(p[1:,:-1]-p[:-1,:-1],p[:-1,1:]-p[:-1,:-1])
    n=np.zeros_like(p)
    for i,j in ((0,0),(0,1),(1,0),(1,1)):n[i:i+nu,j:j+nv]+=face
    n[0]+=n[-1];n[-1]=n[0];n=norm(n)
    # All samples at a pole describe one point, so use its common cap normal.
    for end,neighbor in [(0,1),(-1,-2)]:
        if np.ptp(p[:,end],axis=0).max()<1e-7:
            n[:,end]=norm(n[:,neighbor].mean(0))
    idx=np.arange(n.size//3).reshape(nu+1,nv+1)
    a,b,c1,d=idx[:-1,:-1],idx[1:,:-1],idx[1:,1:],idx[:-1,1:]
    register(name,p.reshape(-1,3),n.reshape(-1,3),np.stack([a,b,c1,a,c1,d],-1),c if isinstance(c,str) else c.reshape(-1,3),head)
def tube(name,points,widths,color,head=False):
    points=np.asarray(points);t=np.linspace(0,1,len(points))
    curve=make_interp_spline(t,points,k=min(2,len(points)-1));radius=PchipInterpolator(t,widths)
    ref=np.eye(3)[np.argmin(np.mean(abs(norm(curve.derivative()(np.linspace(0,1,48)))),axis=0))]
    def rings(a,v):
        tangent=norm(curve.derivative()(v))
        side=norm(np.cross(tangent,ref))
        off=np.cos(a)[...,None]*side+np.sin(a)[...,None]*np.cross(tangent,side)
        return curve(v)+off*radius(v)[...,None],color
    param(name,rings,12,48,head)
def orb(name,center,radii,color,axes=np.eye(3),warp=None,head=True):
    def rings(a,v):
        b=np.pi*(1-v)
        q=np.stack([np.cos(a)*np.sin(b),np.sin(a)*np.sin(b),np.cos(b)],-1)
        if warp is not None:q=warp(q.copy())
        return (q*radii)@axes.T+center,color
    param(name,rings,54,36,head)

# Narrow shoulders flow into a low, pear-shaped rump. The slightly staggered
# feet and the space inside the bent arm stay legible in silhouette.
# An oval of revolution, fuller below the waist, has one uninterrupted profile.
def torso(p):
    x,y,z=np.moveaxis(p,-1,0)
    h=(y-.825)/.585
    width=.267-.103*h
    depth=.237-.078*h
    mid=.027+.036*(1-np.clip(h,-1,1)**2)
    return (np.sqrt(((x+.015*h)/width)**2+h*h+((z-mid)/depth)**2)-1)*depth

def curved_limb(p,points,radii):
    t=np.linspace(0,1,len(points))
    u=np.linspace(0,1,13)
    return limb(p,make_interp_spline(t,points,k=2)(u),PchipInterpolator(t,radii)(u))

def arm_and_hand(p,side):
    # Work in a cropped volume so the fingers can be sampled at a finer pitch.
    lo=[-.62,.53,-.17] if side<0 else [.07,.77,-.12]
    hi=[-.07,1.25,.34] if side<0 else [.78,1.25,.39]
    if sun:
        lo=[-.99,.46,-.12] if side<0 else [.06,.43,-.12]
        hi=[-.06,1.28,.43] if side<0 else [.99,1.28,.43]
    mask=((p>lo)&(p<hi)).all(-1)
    q=p[mask]
    if side<0:
        arm=[[-.146,1.145,.026],[-.278,1.062,.029],[-.435,.962,.067],[-.501,.892,.110],[-.483,.849,.159]]
        palm=[-.483,.813,.180]
        length=[-.06,-.94,.33]; spread=[1,.09,-.08]
    else:
        arm=[[.149,1.145,.024],[.267,1.042,.024],[.370,.976,.044],[.431,.957,.103],[.479,.959,.147]]
        palm=[.509,.969,.170]
        length=[.89,.25,.36]; spread=[.10,-.94,.32]
    if sun:
        stagger=.050 if side<0 else -.035
        arm=[[side*.155,1.13,.280],[side*.293,1.039,.189],
             [side*.446,.953+stagger,.085],[side*.558,.878+stagger,.063],
             [side*.665,.802+stagger,.052]]
        palm=[side*.700,.779+stagger,.043]
        length=[side*.88,-.46,-.025]
        spread=[-side*.46,-.88,.025]
    arm_shape=curved_limb(q,arm,[.079,.070,.060,.053,.039])
    axis=norm(np.array(length))
    across=norm(np.array(spread)-axis*np.dot(spread,axis))
    normal=np.cross(across,axis)
    if sun and normal[2]>0:normal=-normal
    local=(q-palm)@np.stack([across,axis,normal],axis=1)
    # A broad knuckle line tapers into the wrist, with a soft mound at the thumb.
    hand=ell(local,[0,.016,0],[.063,.079,.035])
    for j in [-1,0,1]:
        u=.041*j
        reach=.162-.020*abs(j)-.007*(j<0)
        finger=[[u*.83,.049,0],[u*1.12,.086,.002],[u*1.39,.122-.011*abs(j),.010],[u*1.51,reach,.019]]
        hand=join(hand,curved_limb(local,finger,[.026,.023,.020,.014]),.014)
    thumb=[[.040,-.016,.008],[.068,-.009,.018],[.092,.003,.031],[.106,.021,.042]]
    hand=join(hand,curved_limb(local,thumb,[.031,.028,.022,.016]),.024)
    result=np.full(mask.shape,2.,dtype='f')
    result[mask]=join(arm_shape,hand,.037)
    return result

def body(p):
    if sun:
        offset=.199+.105*(p[...,1]-.68)
        lifted=p.copy(); lifted[...,2]-=offset
        s=torso(lifted)
        waist=.683-.056*(p[...,0]/.34)**2+.021*p[...,0]
        s-=.013*np.clip((waist-p[...,1])/.040,0,1)*np.clip((p[...,1]-.27)/.065,0,1)
    else:s=torso(p)
    for side in [-1,1]:
        lead=.037 if side<0 else -.047
        leg=[[side*.158,.425,.007],[side*.174,.278,lead-.022],[side*.191,.119,lead-.035]]
        foot=(p-[side*.21,.075,lead+.05])@rotation('y',side*17)
        if sun:
            foot_y=.097 if side<0 else -.011
            foot_axes=rotation('z',side*(40 if side<0 else 27))@rotation('x',42)
            heel=np.array([side*(.360 if side<0 else .320),foot_y,.158])
            leg=[[side*.151,.447,.189],[side*.256,.295,.147],heel+[0,.048,-.038]]
            foot=(p-heel)@foot_axes
        s=join(s,limb(p,leg,[.142,.099,.075]),.080)
        s=join(s,ell(foot,[0,0,0],[.134,.081,.200]),.048)
        for j in [-1,0,1]:
            s=join(s,ell(foot,[j*.071,-.020,.125-.018*abs(j)],[.054,.052,.085]),.028)
    for side in [-1,1]:
        arm=arm_and_hand(p,side)
        s=np.where(p[...,1]>1.0,join(s,arm,.081),np.minimum(s,arm))
    return s if sun else np.maximum(s,.009-p[...,1])
def belly(v):
    x,y,z=v.T
    h=(y-.765)/.409
    k=((x+.009*h)/(.202-.055*h))**2+h*h
    edge=np.clip((1-k)/.085,0,1)
    fur=mix(linear(FUR),linear(CREAM),edge*edge*(3-2*edge)*np.clip((z-(.19 if sun else 0))/.075,0,1))
    if sun:
        waist=.683-.056*x*x/.34**2+.021*x
        hem=.236+.033*np.exp(-(x/.11)**2)+.036*(x/.33)**2
        blue=mix(linear('3998be'),linear('58b3d7'),np.clip((z-.05)*2.8,0,1))
        blue=mix(blue,linear('358fb5'),np.clip(1-abs(y-waist+.014)/.011,0,1))
        fabric=np.clip((waist-y)/.009,0,1)*np.clip((y-hem)/.011,0,1)*np.clip((.46-abs(x))/.035,0,1)
        fur=mix(fur,blue,fabric)
    return fur
if sun:
    sculpt('Reclining body and swim trunks',body,belly,([-.98,-.23,-.06],[.98,1.48,.61]),.011)
    tube('Resting tail',[[.04,.475,.106],[.175,.439,.055],[.33,.401,.031],[.49,.313,.025],[.617,.235,.019],[.731,.252,.015],[.787,.312,.012]],[.050,.039,.030,.024,.017,.010,0],FUR)
else:
    # A clear strip of background must remain between the lowered hand and the waist.
    gap_y,gap_z=np.meshgrid(np.linspace(.62,.85,20),np.linspace(-.30,.35,30))
    gap=np.stack([np.full_like(gap_y,-.334),gap_y,gap_z],axis=-1)
    assert body(gap).min()>.012, 'Hand overlaps the waist in the front silhouette'
    sculpt('Torso, arms and feet',body,belly,([-.63,-.041,-.37],[.80,1.48,.45]),.009)
    tube('Tail',[[.015,.403,-.166],[.055,.347,-.37],[.159,.302,-.573],[.330,.33,-.727],[.504,.436,-.740],[.645,.493,-.700],[.757,.451,-.67]],[.055,.045,.035,.027,.021,.014,0],FUR)

head_start=len(parts)
# Construct the face in depth: a high forehead tapers into the jaw, the
# whisker pads project beyond the cheeks, and an open smile cuts into the chin.
def skull(p):
    x,y,z=np.moveaxis(p,-1,0)
    side=p.copy();side[...,0]=abs(x)
    cranium=ell(p,[0,.027,-.025],[.445,.452,.392])
    cheek=ell(side,[.231,-.112,.193],[.201,.165,.190])
    return join(cranium,cheek,.138)
def muzzle(p):
    q=p.copy();q[...,0]=abs(q[...,0])
    pads=ell(q,[.083,-.122,.392],[.145,.109,.151])
    chin=ell(p,[0,-.222,.267],[.246,.154,.158])
    bridge=ell(p,[0,-.065,.377],[.105,.091,.112])
    return join(join(pads,bridge,.044),chin,.058)
def opening(p):
    q=p.copy();q[...,1]-=.050*(q[...,0]/.192)**2
    return ell(q,[0,-.209,.448],[.191,.026,.078])
def face(p):return np.maximum(join(skull(p),muzzle(p),.074),-opening(p))
def furpaint(p):
    dm=muzzle(p);ds=skull(p);base=mix(linear(FUR),linear(CREAM),(ds-dm+.014)/.052)
    # The lip pigment follows the boundary of the mouth cavity continuously.
    cut=opening(p); full=join(ds,dm,.074)
    interior=mix(linear('512c23'),linear('a45547'),np.clip((-p[:,1]-.182)/.095,0,1))
    return mix(base,interior,.50+(-cut-full)/.022)
sculpt('Head and open smile',face,furpaint,([-.53,-.46,-.48],[.53,.52,.56]),.009,True)
# Anchor the whisker roots just inside the curved muzzle.
def skin_depth(x,y):
    zz=np.linspace(.08,.61,420);p=np.stack([zz*0+x,zz*0+y,zz],-1)
    inside=face(p)<0
    assert inside.any(), (x,y)
    return zz[inside][-1]
def nose_shape(q):
    q[...,0]*=.89+.22*q[...,1]
    return q
orb('Nose',[0,-.055,.508],[.083,.053,.052],'33201d',warp=nose_shape)
orb('Nose highlight',[-.026,-.036,.553],[.015,.006,.004],'b8896c')

# Closed ear shells: a broad lobe, a pinched root, an inside fold and a round back.
for side in [-1,1]:
    facing=norm(np.array([side*.48,.12,.87]));right=norm(np.cross([0,1,0],facing));up=np.cross(facing,right)
    ctr=np.array([side*.433,.235,-.095])
    def ear(a,v):
        t=np.pi*(1-v);r=np.sin(t);h=np.cos(t)
        ex=r*np.cos(a);ey=r*np.sin(a)
        bulge=np.where(h>=0,.10*h-.094*h**3+.028*np.exp(-((r-.855)/.115)**2)*h,
                       -.122*abs(h)**.9)
        pos=ctr+(.246*ex+.086*side*ey)[...,None]*right+(.317*ey)[...,None]*up+bulge[...,None]*facing
        edge=np.clip((.923-r)*23,0,1)*(h>0)
        inner=mix(linear('cf8170'),linear('efab91'),np.clip(.47+ey*.4+ex*.14,0,1))
        return pos,mix(linear(FUR),inner,edge)
    param('Ear '+str(side),ear,72,46,True)
    path=[]
    for ex,ey in [(-side*.46,-.48),(-side*.26,-.48),(-side*.08,-.37),(side*.02,-.14)]:
        r=np.hypot(ex,ey);h=np.sqrt(1-r*r)
        height=.10*h-.094*h**3+.028*np.exp(-((r-.855)/.115)**2)*h
        path.append(ctr+(.246*ex+.086*side*ey)*right+.317*ey*up+(height+.003)*facing)
    tube('Fold '+str(side),path,[.001,.009,.006,0],'a0614a',True)

# Set eyes around the rounded brow and draw the pupils on the actual whites.
for side in [-1,1]:
    axes=rotation('y',side*17)@rotation('z',-side*16)
    center=np.array([side*.128,.081,.308])
    radii=np.array([.102,.167,.075])
    orb('Eye '+str(side),center,radii,'fff8e9',axes)
    def eye_point(x,y,offset):
        z=np.sqrt(max(.015,1-(x/radii[0])**2-(y/radii[1])**2))*radii[2]
        return center+axes@np.array([x,y,z+offset])
    arc=[]
    for a in np.linspace(.08*np.pi,.91*np.pi,9):
        x,y=radii[0]*.99*np.cos(a),radii[1]*.99*np.sin(a)
        arc.append(eye_point(x,y,.0015))
    tube('Upper lid '+str(side),arc,[0,.003,.0045,.005,.005,.005,.004,.002,0],'644129',True)
    # Inlaid pupil patches curve with the eye and do not detach in profile.
    gaze_x=-.004-side*.023
    def pupil(a,v):
        b=np.pi*(1-v);r=np.sin(b);h=np.cos(b)
        x=gaze_x+.041*r*np.cos(a);y=-.039+.072*r*np.sin(a)
        z=radii[2]*np.sqrt(np.maximum(.01,1-(x/radii[0])**2-(y/radii[1])**2))+.002+.007*h
        return np.stack([x,y,z],-1)@axes.T+center,'352523'
    param('Pupil '+str(side),pupil,38,26,True)
    glint=eye_point(gaze_x-.019,-.010,.010)
    orb('Eye glint '+str(side),glint,[.009,.012,.004],'fff8e6',axes)
    brow=[]
    for i,y in [(0,.271),(.046,.298),(.103,.295),(.151,.271)]:
        x=side*(.071+i);z=-.025+.392*np.sqrt(max(.02,1-(x/.445)**2-((y-.027)/.452)**2))
        brow.append([x,y,z+.007])
    tube('Brow '+str(side),brow,[.001,.009,.007,0],'513225',True)
    # The cheeks lift at the corners of the grin.
    for idx,(y,dip,tip) in enumerate([(-.121,.020,.077),(-.146,-.010,-.047)]):
        tube('Whisker '+str(side)+' '+str(idx),[[side*.205,y,skin_depth(side*.205,y)-.005],[side*.335,y+dip,.449],[side*.451,y+tip*.67,.442],[side*.568,y+tip,.415]],[.0046,.0042,.0027,0],'50362c',True)
for i,(x,z,dx,h) in enumerate([(-.12,-.024,-.115,.091),(-.085,-.061,.031,.112),(-.145,-.055,-.126,.047)]):
    tube('Crown tuft '+str(i),[[x,.435,z],[x+dx*.38,.465+h*.38,z-.024],[x+dx,.455+h,z-.053]],[.009,.005,0],'593522',True)

if sun:
    # The lenses bow around the muzzle. Both the frame and its temples have depth.
    ivory='fff5de'
    def lens_xy(a,side,scale):
        u=np.sign(np.cos(a))*abs(np.cos(a))**.68
        v=np.sign(np.sin(a))*abs(np.sin(a))**.68
        x=.157*u*(1+.12*v)*scale
        return side*.153+x,.102+.151*v*scale+side*.17*x
    def lens_z(x,y):
        return -.006+.439*np.sqrt(np.maximum(.12,1-(x/.49)**2-((y-.015)/.49)**2))
    for side in [-1,1]:
        def rim(a,v):
            t=v*2*np.pi
            x,y=lens_xy(a,side,.865+.135*np.cos(t))
            return np.stack([x,y,lens_z(x,y)+.014*np.sin(t)],-1),ivory
        param('Ivory frame '+str(side),rim,96,16,True)
        def shade(a,v):
            t=(1-v)*np.pi
            x,y=lens_xy(a,side,.821*np.sin(t))
            z=lens_z(x,y)-.006+.012*np.cos(t)
            tint=mix(linear('141318'),linear('27232a'),np.clip((y-.04)*2.8,0,1))
            return np.stack([x,y,z],-1),tint
        param('Tinted lens '+str(side),shade,76,32,True)
        tube('Folded temple '+str(side),[[side*.293,.154,lens_z(.293,.154)],[side*.339,.139,.275],
             [side*.398,.103,.174],[side*.427,.079,.033],[side*.424,.021,-.045]],
             [.019,.021,.019,.017,.009],ivory,True)
    tube('Saddle bridge',[[-.042,.144,.413],[-.023,.158,.421],[0,.164,.422],[.023,.158,.421],[.042,.144,.413]],
         [.017,.019,.020,.019,.017],ivory,True)

    # Set the back of the head on the cloth while retaining the skull's full depth.
    head_parts=parts[head_start:]
    support=min(coords[:,1].min() for _,coords,_,_,_ in head_parts)
    for _,coords,_,_,_ in head_parts:coords[:,1]+=.003-support
    # Confirm both heels, both palms and the back actually reach the towel.
    body_vertices=parts[0][1]
    for x,z in [(-.70,.03),(.70,.12),(-.36,.68),(.32,.81),(0,.29)]:
        nearby=np.hypot(body_vertices[:,0]-x,body_vertices[:,2]-z)<.17
        assert nearby.any() and body_vertices[nearby,1].min()<.030,(x,z)
    # Ease the last few millimetres of the contact patches against the cloth.
    for _,coords,n,_,_ in parts[:head_start]:
        z=coords[:,1].copy()
        soft=.008
        coords[:,1]=soft*np.logaddexp(0,z/soft)
        n[:,1]/=np.maximum(.025,1/(1+np.exp(-z/soft)))
        n[:]=norm(n)
    def towel(a,v):
        # A thin rounded-rectangle section with a gently rolled fabric edge.
        t=(1-v)*np.pi
        ratio=np.sin(t)
        c=np.cos(a); t_sin=np.sin(a)
        u=np.where(abs(c)<1e-10,0,np.sign(c)*abs(c)**.16)
        w=np.where(abs(t_sin)<1e-10,0,np.sign(t_sin)*abs(t_sin)**.16)
        x=1.11*ratio*u
        y=.86+1.48*ratio*w
        z=-.015+.015*np.cos(t)+.003*np.sin(8*y+1.4*x)*ratio**12
        band=np.maximum(0,1-abs(abs(y-.86)-1.32)/.018)
        pin=np.maximum(0,1-abs(abs(y-.86)-1.27)/.008)
        cloth=mix(linear('9bd3af'),linear('669b84'),.68*band+.52*pin)
        return np.stack([x,y,z],-1),cloth
    param('Mint beach towel',towel,160,280)
    assert .76 < max(p[:,1].max() for _,p,_,_,_ in head_parts) < 1.2
    assert min(p[:,1].min() for _,p,_,_,_ in parts[:-1])>=-1e-5

def export(path):
    blob=bytearray();views=[];acc=[];meshes=[];nodes=[]
    def accessor(data,kind,ctype,normalized=False):
        while len(blob)%4:blob.append(0)
        views.append(dict(buffer=0,byteOffset=len(blob),byteLength=data.nbytes))
        blob.extend(data.tobytes());a=dict(bufferView=len(views)-1,componentType=ctype,count=len(data),type=kind)
        if normalized:a['normalized']=True
        acc.append(a);return len(acc)-1
    for name,p,n,idx,c in parts:
        assert np.isfinite(p).all() and np.isfinite(n).all()
        i=accessor(p.astype('<f4'),'VEC3',5126);acc[i].update(min=p.min(0).tolist(),max=p.max(0).tolist())
        ni=accessor(n.astype('<f4'),'VEC3',5126)
        color=np.zeros((len(c),4),np.uint8);color[:,:3]=np.rint(np.clip(c,0,1)*255);color[:,3]=255
        ci=accessor(color,'VEC4',5121,True);ix=accessor(idx.ravel().astype('<u4'),'SCALAR',5125)
        nodes.append(dict(name=name,mesh=len(meshes)))
        meshes.append(dict(name=name,primitives=[dict(attributes=dict(POSITION=i,NORMAL=ni,COLOR_0=ci),indices=ix,material=0)]))
    doc=dict(asset=dict(version='2.0',generator='Standing Jerry study'),scene=0,scenes=[dict(nodes=list(range(len(nodes))))],
             nodes=nodes,meshes=meshes,materials=[dict(pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.86))],
             buffers=[dict(byteLength=len(blob))],bufferViews=views,accessors=acc)
    js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*(-len(js)%4);blob+=b'\0'*(-len(blob)%4)
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(blob))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(blob),b'BIN\0')+blob)
    print(path,len(parts),'parts',sum(len(t) for _,_,_,t,_ in parts),'triangles')
export(DEST)
