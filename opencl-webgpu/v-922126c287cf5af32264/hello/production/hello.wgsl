struct type_5 {
    member: array<f32>,
}

struct type_7 {
    member: u32,
}

struct type_8 {
    member: type_7,
}

var<private> global: vec3<u32>;
var<private> global_1: vec3<u32> = vec3<u32>(1u, 1u, 1u);
@group(0) @binding(0)
var<storage, read_write> global_2: type_5;
@group(0) @binding(1)
var<storage, read_write> global_3: type_5;
@group(0) @binding(2)
var<uniform> global_4: type_8;

fn function_() {
    let _e15 = global_4.member;
    let _e20 = global[0u];
    if (_e20 < type_7(_e15.member).member) {
        let _e24 = global_2.member[_e20];
        global_3.member[_e20] = (_e24 * _e24);
    }
    return;
}

fn function_1() {
    let _e15 = global_4.member;
    let _e20 = global[0u];
    if (_e20 < type_7(_e15.member).member) {
        let _e24 = global_2.member[_e20];
        global_3.member[_e20] = (_e24 * (_e24 * _e24));
    }
    return;
}

@compute @workgroup_size(1, 1, 1)
fn square(@builtin(global_invocation_id) param: vec3<u32>) {
    global = param;
    function_();
}

@compute @workgroup_size(1, 1, 1)
fn cubic(@builtin(global_invocation_id) param_1: vec3<u32>) {
    global = param_1;
    function_1();
}
